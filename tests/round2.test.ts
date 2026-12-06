import { describe, expect, it, vi, afterEach } from "vitest";
import { classifyQuestion, displayQuestion, originalQuestionUrl } from "../lib/question";
import { analyzeSources, collectSources, sourceExcerpts, validateExtractions } from "../lib/analysis/pipeline";
import { AppError } from "../lib/input";
import { mapSchema, type Extraction, type Source } from "../lib/types";
import { ZhihuClient } from "../lib/zhihu/client";
import { DEFAULT_VIEW, readView, sampleView, spectrumSectors, viewQuery } from "../lib/view-state";
import { readFileSync } from "node:fs";
import { buildPartialMap } from "../lib/analysis/partial";
import { draftFromMap } from "../lib/storage/redis";

afterEach(() => vi.unstubAllGlobals());
const source = (index: number): Source => ({ id: `answer:${index}`, url: `https://www.zhihu.com/question/123/answer/${index}`, questionUrl: "https://www.zhihu.com/question/123", questionTitle: "怎么成为一个数字游民", summary: "先学习可远程交付的技能，积累稳定客户后再出发。", via: "search" });
const extraction = (index: number): Extraction => ({ id: `answer:${index}`, stance: "approach", claim: "先获得稳定远程收入", condition: "具备可远程交付的技能", evidenceType: "experience", quote: "q1", quality: "substantive", qualityReason: "具体做法" });

describe("question intent and identity", () => {
  it.each(["怎么成为一个数字游民", "如何开始远程工作", "转行程序员需要哪些准备", "数字游民需要什么能力", "有哪些学习编程的途径", "失眠怎么办", "零基础入门编程路线", "数字游民可以做哪些工作", "有哪些赚钱方式", "想成为数字游民有什么建议", "成为数字游民从何入手"])("recognizes a method question: %s", question => expect(classifyQuestion(question)).toBe("method"));
  it.each(["数字游民好不好", "该不该休学"])("recognizes an explicit stance question: %s", question => expect(classifyQuestion(question)).toBe("debate"));
  it.each(["如何看待数字游民", "怎么评价大学生gap year", "AI会取代程序员吗", "如何理解内卷"])("keeps broad or predictive questions neutral: %s", question => expect(classifyQuestion(question)).toBe("comparison"));
  it("keeps old URL-only results readable without presenting an invented title", () => {
    const map = mapSchema.parse(JSON.parse(readFileSync("data/snapshots/gap-year.json", "utf8")));
    map.question = "https://www.zhihu.com/question/123";
    map.sources = [];
    expect(displayQuestion(map)).toBe("这个知乎问题");
    expect(originalQuestionUrl(map)).toBe(map.question);
  });
  it("resolves pasted URLs from a search result belonging to the exact question", async () => {
    const client = { search: async () => [source(1)], answers: async (_url: string, title: string) => ({ sources: [{ ...source(1), questionTitle: title }] }) } as unknown as ZhihuClient;
    const result = await collectSources(client, source(1).questionUrl);
    expect(result.question).toBe(source(1).questionTitle);
    expect(result.questionUrl).toBe(source(1).questionUrl);
  });
  it("reports a failed search upstream instead of claiming there are no answers", async () => {
    const client = { search: async () => { throw new AppError("UPSTREAM_HTTP_429", "检索请求较多"); } } as unknown as ZhihuClient;
    await expect(collectSources(client, "怎么成为一个数字游民")).rejects.toMatchObject({ code: "UPSTREAM_HTTP_429" });
  });
});

describe("bounded method analysis and recovery", () => {
  it("isolates unsupported replies and keeps their original sources readable", async () => {
    const sources = [source(1), source(2)];
    const responses = ["服务介绍，并非整理结果", JSON.stringify({items:[{...extraction(1),id:"s1"}]}), "仍未返回分析",
      JSON.stringify({overview:"先建立稳定收入",camps:[{id:"c1",label:"远程收入",claim:"先准备技能",sourceIds:["s1"],evidence:[],representativeIds:["s1"]}],consensus:[],disagreements:[],nextQuestions:[],hasOpposition:false})];
    const client = {model:async()=>responses.shift()!} as unknown as ZhihuClient;
    const map = await analyzeSources(client,"怎么成为一个数字游民",sources,[]);
    expect(map.sources[1].quality).toBe("unreviewed"); expect(map.sources[1].stance).toBe("unclear");
    expect(map.sources[1].quote).toBe(""); expect(map.sources[1].claim).toBe("");
    const view=sampleView(map);expect(view.sources).toHaveLength(2);expect(view.stats.counted).toBe(1);expect(view.unassigned.map(item=>item.id)).toEqual([sources[1].id]);
  });
  it("does not present a fabricated map when no source could be analyzed", async () => {
    const client={model:async()=>"服务介绍"} as unknown as ZhihuClient;
    await expect(analyzeSources(client,"怎么成为一个数字游民",[source(1)],[])).rejects.toMatchObject({code:"MODEL_UNAVAILABLE"});
  });
  it("cannot treat an unreviewed record as an analyzed stance", () => {
    expect(()=>validateExtractions({items:[{...extraction(1),quality:"unreviewed",quote:source(1).summary}]},[source(1)])).toThrow("Unreviewed source");
  });
  it("extracts six sources at a time, saves progress and groups methods without opposition", async () => {
    const sources = Array.from({ length: 13 }, (_, index) => source(index + 1));
    const batches: number[] = [], checkpoints: number[] = [];
    const client = { model: async (prompt: string) => {
      if (prompt.includes('只返回JSON {"items"')) {
        expect(prompt).toContain("具体做法、准备条件和风险");
        expect(prompt).not.toContain('"summary":');
        expect(prompt).not.toContain('"stance":"support|oppose');
        const items = [...prompt.matchAll(/"id":"s(\d+)","questionTitle"/g)].map(match => ({ ...extraction(Number(match[1])), id: `s${match[1]}` }));
        batches.push(items.length); return JSON.stringify({ items });
      }
      return JSON.stringify({ overview: "先获得收入，再准备移动生活", camps: [{ id: "c1", label: "先建立远程收入", claim: "掌握技能并积累客户", sourceIds: sources.map((_, index) => `s${index + 1}`), evidence: [], representativeIds: ["s1"] }], consensus: [], disagreements: [], nextQuestions: [], hasOpposition: false });
    } } as unknown as ZhihuClient;
    const map = await analyzeSources(client, "怎么成为一个数字游民", sources, [], undefined, async items => { checkpoints.push(items.length); });
    expect(batches).toEqual([6, 6, 1]); expect(checkpoints).toEqual([6, 12, 13]);
    expect(map.questionKind).toBe("method"); expect(map.hasOpposition).toBe(false); expect(map.camps[0].sourceIds).toHaveLength(13);
    expect(map.sources.every(item => item.quote === sources[0].summary)).toBe(true);
  });
  it("resumes validated extractions without sending them to the model again", async () => {
    const sources = [source(1), source(2)];
    let calls = 0;
    const client = { model: async (prompt: string) => {
      calls++;
      expect(prompt).toContain("方法路径图");
      return JSON.stringify({ overview: "技能与收入准备", camps: [{ id: "c1", label: "远程技能", claim: "先建立收入", sourceIds: ["s1", "s2"], evidence: [], representativeIds: ["s1"] }], consensus: [], disagreements: [], nextQuestions: [], hasOpposition: false });
    } } as unknown as ZhihuClient;
    const map = await analyzeSources(client, "怎么成为一个数字游民", sources, [], undefined, undefined, [1, 2].map(index => ({ ...extraction(index), quote: sources[0].summary })));
    expect(calls).toBe(1); expect(map.sources).toHaveLength(2);
  });
  it("identifies the model stage when an upstream request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 503 })));
    await expect(new ZhihuClient("test").model("test")).rejects.toMatchObject({ code: "UPSTREAM_HTTP_503", message: "已找到相关回答，观点整理暂未完成。请重试。" });
  });
  it("sends one complete task with its source boundary and no role-only message", async () => {
    const request = vi.fn().mockResolvedValue(Response.json({choices:[{message:{content:'{"ok":true}'}}]}));
    vi.stubGlobal("fetch", request);
    await expect(new ZhihuClient("test").model("请整理给定资料")).resolves.toBe('{"ok":true}');
    const body = JSON.parse(request.mock.calls[0][1].body) as {messages:{role:string;content:string}[]};
    expect(body.messages).toHaveLength(1); expect(body.messages[0].role).toBe("user");
    expect(body.messages[0].content).toContain("请整理给定资料");
    expect(body.messages[0].content).toBe("请整理给定资料");
  });
  it("uses literal passages while retaining the complete summary separately", () => {
    const summary = "这是一个很长的公开摘要。".repeat(70) + "\n最后的适用条件也必须保留。";
    const excerpts = sourceExcerpts(summary);
    expect(excerpts.every(excerpt => excerpt.length <= 140 && summary.includes(excerpt))).toBe(true);
    expect(excerpts.length).toBeGreaterThan(0);
    // Analysis passages remain exact substrings of the material kept on Source.
  });
});

describe("proportional spectrum and shareable room", () => {
  it("makes a useful partial map only from grounded completed work", () => {
    const sources=[source(1),source(2),source(3)];
    const item={...extraction(1),claim:"先准备稳定收入和现金缓冲",quote:sources[0].summary};
    const map=buildPartialMap("怎么成为一个数字游民",sources,[item],[],"test");
    expect(map).not.toBeNull();if(!map)throw Error("Expected partial map");
    expect(map.analysisStatus).toBe("partial");expect(map.pendingCount).toBe(2);expect(map.groupingMode).toBe("topic_rules");
    expect(map.camps[0].sourceIds).toEqual([sources[0].id]);expect(map.consensus).toEqual([]);expect(map.disagreements).toEqual([]);
    const jobMap=buildPartialMap("怎么成为一个数字游民",sources,[{...item,claim:"按招聘信息验证技能，先拿到稳定远程岗位"}],[],"test");
    expect(jobMap?.camps[0].label).toBe("远程工作");
    expect(map.sources[1].claim).toBe("");expect(map.sources[1].summary).toBe(sources[1].summary);
    const view=sampleView(map);expect(view.sources).toHaveLength(3);expect(view.stats.counted).toBe(1);expect(view.unassigned).toHaveLength(2);
    const restored=draftFromMap(map,"new-version");
    expect(restored.items.map(row=>row.id)).toEqual([sources[0].id]);expect(restored.sources.map(row=>row.summary)).toEqual(sources.map(row=>row.summary));
  });
  it("cannot turn missing or fabricated extraction into a fallback answer", () => {
    expect(buildPartialMap("怎么成为一个数字游民",[source(1)],[],[],"test")).toBeNull();
    expect(buildPartialMap("怎么成为一个数字游民",[source(1)],[{...extraction(1),quote:"编造的原文"}],[],"test")).toBeNull();
  });
  it("uses exact counts for area, including a small minority", () => {
    const sectors = spectrumSectors([1, 3, 7, 19]);
    expect(sectors.reduce((sum, sector) => sum + sector.angle, 0)).toBeCloseTo(128);
    expect(sectors[3].angle / sectors[0].angle).toBeCloseTo(19);
    expect(sectors[1].start).toBeCloseTo(sectors[0].end);
    expect(spectrumSectors([0, 0]).every(sector => sector.path === "")).toBe(true);
  });
  it("includes the open room and all filters in a shared URL", () => {
    const state = { ...DEFAULT_VIEW, camp: "c2", room: "c2", time: "unknown" as const, clean: false };
    expect(readView(viewQuery(state), ["c1", "c2"])).toEqual(state);
    expect(readView("room=not-a-camp", ["c1"]).room).toBe("");
  });
});

import { describe, expect, it } from "vitest";
import { normalizeInput, parseAnswerUrl } from "../lib/input";
import { analyzeSources, dedupeSources, validateExtractions, validateSynthesis, reconcileSynthesis } from "../lib/analysis/pipeline";
import type { ZhihuClient } from "../lib/zhihu/client";
import { metrics } from "../lib/metrics";
import { beijingDay } from "../lib/storage/redis";
import type { Source, Extraction, AnalyzedSource, Camp } from "../lib/types";

const a: Source = { id: "answer:456", url: "https://www.zhihu.com/question/123/answer/456?utm_source=openapi", questionUrl: "https://www.zhihu.com/question/123", questionTitle: "示例问题", summary: "如果没有明确计划，休学可能只是推迟问题。", via: "answers" };
const b: Source = { ...a, id: "answer:789", url: "https://www.zhihu.com/question/123/answer/789", summary: "在经济允许时，有计划的探索值得尝试。" };
const x: Extraction = { id: a.id, stance: "oppose", claim: "反对没有计划的休学", condition: "缺乏计划", evidenceType: "reasoning", quote: "休学可能只是推迟问题", quality: "substantive", qualityReason: "解释了时间与问题的关系" };
const y: Extraction = { ...x, id: b.id, stance: "conditional", quote: "有计划的探索值得尝试" };
const camps: Camp[] = [{ id: "c1", label: "谨慎", claim: "谨慎看待", sourceIds: [a.id], evidence: [{ text: "问题不一定被解决", sourceIds: [a.id] }], representativeIds: [a.id] }, { id: "c2", label: "有条件探索", claim: "有计划再行动", sourceIds: [b.id], evidence: [], representativeIds: [b.id] }];

describe("input and source boundaries", () => {
  it("accepts a real question URL and removes query noise", () => expect(normalizeInput("https://www.zhihu.com/question/123?utm_source=x")).toBe("https://www.zhihu.com/question/123"));
  it.each(["http://127.0.0.1/question/123", "https://www.zhihu.com.evil.com/question/123", "https://www.zhihu.com@evil.com/question/123", "https://www.zhihu.com:444/question/123", "https://www.zhihu.com/question/123/answer/456", "https://zhuanlan.zhihu.com/p/123"])("rejects non-question or unsafe URLs: %s", value => expect(() => normalizeInput(value)).toThrow());
  it("does not lose precision on a large URL answer ID", () => expect(parseAnswerUrl("https://www.zhihu.com/question/2103808812603930368/answer/2103896217524639695")?.id).toBe("answer:2103896217524639695"));
  it("dedupes by actual URL-derived identity while retaining known metadata", () => {
    const result = dedupeSources([{ ...a, author: "公开作者", votes: 0, summary: a.summary + "还有一些补充。", via: "search" }, a]);
    expect(result).toHaveLength(1); expect(result[0].author).toBe("公开作者"); expect(result[0].votes).toBe(0); expect(result[0].summary).toContain("补充"); expect(result[0].retrievalScore).toBeUndefined();
  });
});
describe("grounding validation", () => {
  it("restores selected quote options and short transport IDs to original sources", async () => {
    const responses = [JSON.stringify({ items: [{ ...x, id: "s1", quote: "q1" }, { ...y, id: "s2", quote: "q1" }] }),
      JSON.stringify({ overview: "分歧在条件", camps, consensus: [], disagreements: [], nextQuestions: [], hasOpposition: false }).replaceAll(a.id, "s1").replaceAll(b.id, "s2")];
    const client = { model: async (prompt: string) => { expect(prompt).not.toContain(a.id); return responses.shift()!; } } as unknown as ZhihuClient;
    const map = await analyzeSources(client, "应该选择间隔年吗？", [a, b], []);
    expect(map.sources[0].id).toBe(a.id);
    expect(map.sources[0].quote).toBe(a.summary);
    expect(map.camps[0].sourceIds).toEqual([a.id]);
  });
  it("accepts literal source quotes", () => expect(validateExtractions({ items: [x, y] }, [a, b])).toHaveLength(2));
  it("preserves useful evidence whose stance is unclear", () => expect(validateExtractions({ items: [{ ...x, stance: "unclear" }] }, [a])[0].quality).toBe("substantive"));
  it("rejects paraphrases presented as quotes", () => expect(() => validateExtractions({ items: [{ ...x, quote: "休学一定是坏的" }] }, [a])).toThrow());
  it("rejects missing, duplicate or invented sources", () => {
    expect(() => validateExtractions({ items: [x] }, [a, b])).toThrow();
    expect(() => validateExtractions({ items: [x, x] }, [a, b])).toThrow();
    expect(() => validateExtractions({ items: [{ ...x, id: "made-up" }] }, [a])).toThrow();
  });
  const synthesis = { overview: "分歧在条件", camps, consensus: [{ text: "都强调计划", sourceIds: [a.id, b.id] }], disagreements: [], nextQuestions: [], hasOpposition: false };
  it("accepts shared premises supported across camps", () => expect(validateSynthesis(synthesis, [a, b], [x, y]).camps).toHaveLength(2));
  it("rejects a consensus supported by only one camp", () => expect(() => validateSynthesis({ ...synthesis, consensus: [{ text: "共识", sourceIds: [a.id] }] }, [a, b], [x, y])).toThrow());
  it("rejects a representative outside its camp", () => expect(() => validateSynthesis({ ...synthesis, camps: [{ ...camps[0], representativeIds: [b.id] }, camps[1]] }, [a, b], [x, y])).toThrow());
  it("rejects omission of a usable minority answer", () => expect(() => validateSynthesis({ ...synthesis, camps: [camps[0]], consensus: [] }, [a, b], [x, y])).toThrow());
  it("keeps missing minority assignments explicit instead of hiding them or guessing a camp", () => {
    const result = reconcileSynthesis({ ...synthesis, camps: [camps[0]], consensus: [] }, [a, b], [x, y]);
    expect(result.unassignedIds).toEqual([b.id]);
    expect(result.camps[0].sourceIds).toEqual([a.id]);
  });
});
describe("honest sample metrics", () => {
  const source = { ...a, ...x } as AnalyzedSource;
  it("does not replace missing votes with zero", () => expect(metrics([source], [camps[0]], false).voteShares).toBeNull());
  it("does not compute an entropy score from insufficient samples", () => expect(metrics([source], [camps[0]], true).controversy).toBeNull());
  it("recomputes percentages and counts from the selected sample", () => { const result = metrics([source], camps, true); expect(result.counts).toEqual([1, 0]); expect(result.counted).toBe(1); });
  it("resets daily budget on the Beijing midnight boundary", () => { expect(beijingDay(new Date("2026-11-30T15:59:59Z"))).toBe("2026-11-30"); expect(beijingDay(new Date("2026-11-30T16:00:00Z"))).toBe("2026-12-01"); });
});

import { z } from "zod";
import { cacheId, AppError, normalizeInput } from "../input";
import { DEMOS, matchDemo } from "../demo";
import { extractionSchema, synthesisSchema, mapSchema, type Source, type Extraction, type PrismMap, type Synthesis } from "../types";
import { ZhihuClient } from "../zhihu/client";
import { diverseSample, representatives } from "../ranking";
import { GROUPING_VERSION, classifyQuestion, cleanQuestionTitle } from "../question";
import { canReuseExtraction, explicitCategory, prepareMap } from "../grouping";
import { analysisInstructions } from "./question-instructions";

export const PROMPT_VERSION = "prism-2026-12-07-v4";
type Progress = (stage: string, message: string) => void;

export function sourceExcerpts(summary: string): string[] {
  // These are bounded literal passages for analysis, not a replacement for the
  // complete official summary retained on Source and shown in the reader.
  return (summary.match(/[^。！？\n]+[。！？]?/g) ?? [summary]).map(text => text.trim().slice(0, 140)).filter(Boolean).slice(0, 14);
}

export function dedupeSources(sources: Source[]): Source[] {
  const result = new Map<string, Source>();
  for (const source of sources) {
    const old = result.get(source.id);
    if (!old) result.set(source.id, source);
    else result.set(source.id, { ...old, ...source, summary: old.summary.length >= source.summary.length ? old.summary : source.summary,
      author: old.author ?? source.author, votes: old.votes ?? source.votes, editedAt: old.editedAt ?? source.editedAt,
      avatarUrl: old.avatarUrl ?? source.avatarUrl,
      retrievalScore: old.retrievalScore !== undefined || source.retrievalScore !== undefined ? (old.retrievalScore ?? 0) + (source.retrievalScore ?? 0) : undefined,
      queryAngles: [...new Set([...(old.queryAngles ?? []), ...(source.queryAngles ?? [])])] });
  }
  return [...result.values()];
}
export function parseJson(text: string): unknown {
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(stripped); }
  catch { throw new AppError("MODEL_FORMAT", "分析结果暂时无法校验，请稍后重试。", 502); }
}
export function validateExtractions(value: unknown, sources: Source[]): Extraction[] {
  const parsed = z.object({ items: z.array(extractionSchema) }).parse(value);
  const ids = new Set<string>();
  for (const item of parsed.items) {
    const source = sources.find(s => s.id === item.id);
    if (!source || ids.has(item.id)) throw new Error("Unknown or duplicate source ID");
    ids.add(item.id);
    if (item.quality === "unreviewed" && (item.stance !== "unclear" || item.claim.trim() || item.condition.trim() || item.quote.trim() || item.evidenceType !== "none")) throw new Error("Unreviewed source cannot contain synthesized analysis");
    if (item.quote && !source.summary.includes(item.quote)) throw new Error("Quote is not a literal substring");
    // A useful account can still be ambiguous about the question's proposition.
    // Preserve that uncertainty instead of forcing a side or calling it low quality.
    if (item.quality === "substantive" && (item.quote.trim().length < 1 || !item.claim.trim())) throw new Error("Substantive item lacks grounded claim");
    if (item.evidenceType !== "none" && !item.quote.trim()) throw new Error("Evidence needs a literal quote");
  }
  if (ids.size !== sources.length) throw new Error("Missing sources");
  return parsed.items;
}
export function validateSynthesis(value: unknown, sources: Source[], extracted: Extraction[]): Synthesis {
  const output = synthesisSchema.parse(value);
  const ids = new Set(sources.map(s => s.id));
  const used = new Set<string>();
  const campIds = new Set<string>();
  const checkRefs = (refs: string[]) => { if (new Set(refs).size !== refs.length || refs.some(id => !ids.has(id))) throw new Error("Invalid source reference"); };
  for (const camp of output.camps) {
    if (campIds.has(camp.id)) throw new Error("Duplicate camp");
    campIds.add(camp.id); checkRefs(camp.sourceIds);
    for (const id of camp.sourceIds) {
      const item = extracted.find(x => x.id === id)!;
      if (used.has(id) || item.stance === "unclear" || ["promotion", "off_topic", "duplicate"].includes(item.quality)) throw new Error("Invalid camp membership");
      used.add(id);
    }
    for (const statement of camp.evidence) {
      checkRefs(statement.sourceIds);
      if (statement.sourceIds.some(id => !camp.sourceIds.includes(id))) throw new Error("Evidence is outside its camp");
    }
    checkRefs(camp.representativeIds);
    if (camp.representativeIds.some(id => !camp.sourceIds.includes(id))) throw new Error("Invalid representative");
  }
  const expected = extracted.filter(x => x.stance !== "unclear" && !["promotion", "off_topic", "duplicate"].includes(x.quality));
  checkRefs(output.unassignedIds);
  if (output.unassignedIds.some(id => used.has(id))) throw new Error("Assigned source cannot also be unassigned");
  if (expected.some(x => !used.has(x.id) && !output.unassignedIds.includes(x.id))) throw new Error("Synthesis omitted a usable source");
  for (const item of output.consensus) {
    checkRefs(item.sourceIds);
    if (new Set(output.camps.filter(c => item.sourceIds.some(id => c.sourceIds.includes(id))).map(c => c.id)).size < 2) throw new Error("Consensus needs cross-camp support");
  }
  for (const item of output.disagreements) {
    checkRefs(item.sourceIds);
    if (new Set(output.camps.filter(c => item.sourceIds.some(id => c.sourceIds.includes(id))).map(c => c.id)).size < 2) throw new Error("Disagreement needs multiple camps");
  }
  if (output.hasOpposition && output.camps.length < 2) throw new Error("Opposition needs multiple camps");
  return output;
}

export function reconcileSynthesis(value: unknown, sources: Source[], extracted: Extraction[]): Synthesis {
  const output = synthesisSchema.parse(value);
  const eligible = new Set(extracted.filter(x => x.stance !== "unclear" && !["promotion", "off_topic", "duplicate"].includes(x.quality)).map(x => x.id));
  const occurrences = new Map<string, number>();
  for (const camp of output.camps) for (const id of camp.sourceIds) occurrences.set(id, (occurrences.get(id) ?? 0) + 1);
  // Conflicted or missing assignments remain visible and explicitly ungrouped, rather than guessed.
  output.camps = output.camps.map(camp => {
    const sourceIds = camp.sourceIds.filter(id => eligible.has(id) && occurrences.get(id) === 1);
    return { ...camp, sourceIds, evidence: camp.evidence.filter(e => e.sourceIds.every(id => sourceIds.includes(id))),
      representativeIds: camp.representativeIds.filter(id => sourceIds.includes(id)) };
  }).filter(camp => camp.sourceIds.length > 0);
  const assigned = new Set(output.camps.flatMap(camp => camp.sourceIds));
  output.unassignedIds = [...eligible].filter(id => !assigned.has(id));
  const crossCamp = (refs: string[]) => refs.every(id => assigned.has(id)) && output.camps.filter(c => refs.some(id => c.sourceIds.includes(id))).length >= 2;
  output.consensus = output.consensus.filter(s => crossCamp(s.sourceIds));
  output.disagreements = output.disagreements.filter(s => crossCamp(s.sourceIds));
  output.hasOpposition = output.hasOpposition && output.camps.length >= 2;
  return validateSynthesis(output, sources, extracted);
}

export async function collectSources(client: ZhihuClient, input: string, onProgress: Progress = () => {}, suppliedQueries?: readonly string[], suppliedTitle?: string) {
  const demo = matchDemo(input);
  if (input.startsWith("https://")) {
    let question = cleanQuestionTitle(suppliedTitle);
    if (!question) {
      onProgress("title", "正在读取问题标题");
      try { question = (await client.search(input)).filter(s => s.questionUrl === input).map(s => cleanQuestionTitle(s.questionTitle)).find(Boolean); }
      catch { /* Title lookup is optional; answer retrieval reports actual availability. */ }
    }
    const title = question || "这个知乎问题";
    const result = await client.answers(input, title);
    let sources = result.sources;
    if (result.nextOffset !== undefined) {
      try { sources = dedupeSources([...sources, ...(await client.answers(input, title, result.nextOffset)).sources]); } catch { /* first page remains usable */ }
    }
    return { sources: diverseSample(sources, 40), queries: [input], question: title, questionUrl: input };
  }
  const kind = classifyQuestion(input), method = kind === "method";
  const queries = [...new Set(suppliedQueries ?? (demo ? [...demo.queries, `${input} 研究 反例`] : method ? [input, `${input} 方法 路径`, `${input} 经验 准备 条件`, `${input} 难点 成本 风险`] : kind === "debate" ? [input, `${input} 支持 反对`, `${input} 经历 适用条件`, `${input} 研究 数据 反例`] : [input, `${input} 划分 口径`, `${input} 判断 条件`, `${input} 不同解释`]))].slice(0, 4);
  onProgress("search", "正在检索相关公开回答");
  const searchResults: Source[] = [];
  const searchErrors: unknown[] = [];
  let searchSucceeded = false;
  for (let i = 0; i < queries.length; i += 2) {
    const results = await Promise.allSettled(queries.slice(i, i + 2).map(query => client.search(query)));
    for (const r of results) {
      if (r.status === "fulfilled") { searchSucceeded = true; searchResults.push(...r.value); }
      else searchErrors.push(r.reason);
    }
  }
  const unique = dedupeSources(searchResults);
  if (!unique.length) {
    if (!searchSucceeded && searchErrors[0] instanceof AppError) throw searchErrors[0];
    throw new AppError("NO_RESULTS", "没有找到相关回答。试试更具体的问法，或粘贴知乎问题链接。", 404);
  }
  const questionCounts = new Map<string, { title: string; n: number }>();
  for (const s of unique) { const old = questionCounts.get(s.questionUrl); questionCounts.set(s.questionUrl, { title: s.questionTitle, n: (old?.n ?? 0) + 1 }); }
  const questions = [...questionCounts.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 2);
  onProgress("sources", "正在读取问题下的官方回答摘要");
  const extra = await Promise.allSettled(questions.map(([url, q]) => client.answers(url, q.title)));
  const expanded = extra.flatMap(r => r.status === "fulfilled" ? r.value.sources : []);
  const merged = dedupeSources([...unique, ...expanded]);
  return { sources: diverseSample(merged, 40), queries, question: input, questionUrl: undefined };
}

export async function analyzeSources(client: ZhihuClient, question: string, sources: Source[], queries: string[], onProgress: Progress = () => {}, checkpoint?: (items: Extraction[]) => Promise<void>, resumeItems: Extraction[] = []): Promise<PrismMap> {
  if (!sources.length) throw new AppError("NO_RESULTS", "这个问题没有可分析的公开摘要。", 404);
  let repairUsed = false;
  const questionKind = classifyQuestion(question);
  const method = questionKind === "method";
  const debate = questionKind === "debate", instructions = analysisInstructions(questionKind);
  const validateForQuestion = (value: unknown, batch: Source[]) => {
    const items=validateExtractions(value,batch);
    for (const item of items) {
      if (!canReuseExtraction(question,item)) throw new Error("Extraction uses the wrong question model");
      if (questionKind==="classification" && item.stance!=="unclear" && !explicitCategory("",question,item.category)) throw new Error("Classification needs a content category");
    }
    return items;
  };
  const quoteOptions = new Map(sources.map(source => [source.id, sourceExcerpts(source.summary)]));
  const packedSource = (source: Source) => ({ id: source.id, questionTitle: source.questionTitle,
    quoteOptions: Object.fromEntries((quoteOptions.get(source.id) ?? []).map((text, index) => [`q${index + 1}`, text])) });
  const aliases = new Map(sources.map((source, index) => [source.id, `s${index + 1}`]));
  const originalIds = new Map([...aliases].map(([original, alias]) => [alias, original]));
  async function callModel(prompt: string): Promise<string> {
    for (const [original, alias] of aliases) prompt = prompt.replaceAll(JSON.stringify(original), JSON.stringify(alias));
    let text: string;
    try { text = await client.model(prompt); }
    catch (error) {
      if (repairUsed || !(error instanceof AppError) || !["UPSTREAM_HTTP_429", "UPSTREAM_HTTP_502", "UPSTREAM_HTTP_503", "UPSTREAM_HTTP_504"].includes(error.code)) throw error;
      // One shared recovery allowance: a transient service failure or a format repair, never both.
      repairUsed = true;
      text = await client.model(prompt);
    }
    let value: unknown;
    try { value = parseJson(text); } catch { return text; }
    function restore(value: unknown): unknown {
      if (Array.isArray(value)) return value.map(restore);
      if (value && typeof value === "object") {
        const restored = Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
          key === "id" && typeof item === "string" ? originalIds.get(item) ?? item :
          ["sourceIds", "representativeIds"].includes(key) && Array.isArray(item) ? item.map(id => originalIds.get(id) ?? id) : restore(item)]));
        if (typeof restored.id === "string" && typeof restored.quote === "string" && /^q\d+$/.test(restored.quote)) {
          const literal = quoteOptions.get(restored.id)?.[Number(restored.quote.slice(1)) - 1];
          if (literal) restored.quote = literal;
        }
        return restored;
      }
      return value;
    }
    return JSON.stringify(restore(value));
  }
  async function validated<T>(prompt: string, validate: (value: unknown) => T, repairSources?: Source[], acceptPartial?: (items: Extraction[]) => Promise<void>): Promise<T> {
    const text = await callModel(prompt);
    let value: unknown;
    try { value = parseJson(text); return validate(value); }
    catch (error) {
      console.warn("prism_model_validation", { code: error instanceof AppError ? error.code : error instanceof z.ZodError ? "SCHEMA" : "REFERENCES",
        issues: error instanceof z.ZodError ? error.issues.map(issue => ({ code: issue.code, path: issue.path })) : error instanceof Error ? error.message : "unknown" });
      // An unrelated prose reply is not a JSON-format typo. Isolate its batch
      // instead of repeating the same unsupported request and losing all work.
      if (error instanceof AppError && error.code === "MODEL_FORMAT") throw error;
      // Repair only the faulty extractions. Rewriting all valid quotes introduces avoidable errors.
      if (repairSources && value && typeof value === "object" && "items" in value && Array.isArray(value.items)) {
        const good = new Map<string, Extraction>();
        for (const source of repairSources) {
          const candidates = value.items.filter((item: { id?: string }) => item?.id === source.id);
          if (candidates.length !== 1) continue;
          try { good.set(source.id, validateForQuestion({ items: candidates }, [source])[0]); } catch { /* requires repair */ }
        }
        const invalid = repairSources.filter(source => !good.has(source.id));
        if (good.size && acceptPartial) await acceptPartial([...good.values()]);
        if (!invalid.length) return validate({ items: repairSources.map(source => good.get(source.id)) });
        if (repairUsed) throw new AppError("ANALYSIS_INVALID", "本次分析没有通过引用与结构校验，请稍后再试。", 502);
        repairUsed = true;
        const fix = await callModel(`以下是「${question}」分析中未通过校验的回答摘要。只对这里的 ${invalid.length} 条重新抽取，其他条不要输出。不能检索。quote 直接复制摘要连续原文6至80字，逐字复制，不增加标点，不删空格；不要引用摘要外的句子。${instructions.grouping}只返回 JSON {"items":[{"id":"原id","stance":"${instructions.stance}","category":"${instructions.category}","claim":"主张或做法","condition":"条件或空字符串","evidenceType":"experience|research|policy|reasoning|none","quote":"连续原文","quality":"substantive|low_signal|promotion|off_topic|duplicate","qualityReason":"简短理由"}]}。每个来源恰好一次。资料：${JSON.stringify(invalid.map(s => ({ id: s.id, summary: s.summary })))}`);
        let fixed: Extraction[];
        try { fixed = validateForQuestion(parseJson(fix), invalid); } catch { throw new AppError("ANALYSIS_INVALID", "本次分析没有通过引用与结构校验，请稍后再试。", 502); }
        for (const item of fixed) good.set(item.id, item);
        return validate({ items: repairSources.map(source => good.get(source.id)) });
      }
      if (repairUsed) throw new AppError("ANALYSIS_INVALID", "本次分析没有通过引用与结构校验，请稍后再试。", 502);
      repairUsed = true;
      const repaired = await callModel(`${prompt}\n上次结果未通过校验。请重新按格式输出。每个来源恰好一次，quote 必须是输入摘要的连续原文，不改空格或标点；只使用合法来源 ID，不能漏项。`);
      try { return validate(parseJson(repaired)); } catch { throw new AppError("ANALYSIS_INVALID", "本次分析没有通过引用与结构校验，请稍后再试。", 502); }
    }
  }
  const extracted: Extraction[] = [];
  for (const item of resumeItems) {
    if (item.quality === "unreviewed") continue;
    const source = sources.find(s => s.id === item.id);
    if (source && !extracted.some(e => e.id === item.id)) {
      try { extracted.push(...validateForQuestion({ items: [item] }, [source])); } catch { /* Invalid or obsolete checkpoint items are re-extracted. */ }
    }
  }
  const pending = sources.filter(s => !extracted.some(item => item.id === s.id));
  for (let offset = 0; offset < pending.length;) {
    const batch: Source[] = [];
    let characters = 0;
    while (offset < pending.length && batch.length < 6) {
      const source = pending[offset], length = JSON.stringify(packedSource(source)).length;
      if (batch.length > 0 && characters + length > 6000) break;
      batch.push(source); characters += length; offset++;
    }
    onProgress("extract", `正在整理${instructions.progress} · ${extracted.length}/${sources.length}`);
    const extractPrompt = `请根据这些资料整理“${question}”的${instructions.task}。${instructions.grouping}只返回JSON {"items":[{"id":"资料id","stance":"${instructions.stance}","category":"${instructions.category}","claim":"回答的实际判断或做法，70字内","condition":"适用条件与比较口径，未知留空","evidenceType":"experience或research或policy或reasoning或none","quote":"从quoteOptions选一个键，如q1","quality":"substantive或low_signal或promotion或off_topic或duplicate","qualityReason":"理由"}]}。每份资料一项；同一份资料的多种做法合并概括。个人经历、低赞和风险提醒不等于低质量。不检索或补造资料之外的信息。\n${JSON.stringify(batch.map(packedSource))}`;
    try {
      const items = await validated(extractPrompt, value => validateForQuestion(value, batch), batch, async accepted => {
        for (const item of accepted) if (!extracted.some(previous => previous.id === item.id)) extracted.push(item);
        if (checkpoint) await checkpoint(extracted);
      });
      for (const item of items) if (!extracted.some(previous => previous.id === item.id)) extracted.push(item);
      if (checkpoint) await checkpoint(extracted);
    } catch (error) {
      if (!(error instanceof AppError) || !["MODEL_FORMAT", "ANALYSIS_INVALID"].includes(error.code)) throw error;
      for (const source of batch.filter(item => !extracted.some(previous => previous.id === item.id))) {
        onProgress("extract", `正在逐条整理 · ${extracted.length}/${sources.length}`);
        const singlePrompt = `问题：${question}\n请概括这份资料的${instructions.task}。${instructions.grouping}只返回JSON {"items":[{"id":"${source.id}","stance":"${instructions.stance}","category":"${instructions.category}","claim":"一句话概括，70字内","condition":"条件与口径，未知留空","evidenceType":"experience或research或policy或reasoning或none","quote":"从quoteOptions选一个键如q1","quality":"substantive或low_signal或promotion或off_topic或duplicate","qualityReason":"简短理由"}]}。items只能有一项：多种做法合并概括，不拆成重复id。资料不足才unclear，个人经历和风险提醒不是低质量。\n${JSON.stringify(packedSource(source))}`;
        try {
          const items = await validated(singlePrompt, value => validateForQuestion(value, [source]), [source]);
          extracted.push(...items);
        } catch (failure) {
          if (!(failure instanceof AppError) || !["MODEL_FORMAT", "ANALYSIS_INVALID"].includes(failure.code)) throw failure;
          extracted.push({ id: source.id, stance: "unclear", claim: "", condition: "", evidenceType: "none", quote: "", quality: "unreviewed", qualityReason: "这条摘要暂未完成整理，保留原文供你阅读。" });
        }
        if (checkpoint) await checkpoint(extracted);
      }
    }
  }
  if (extracted.every(item => item.quality === "unreviewed")) throw new AppError("MODEL_UNAVAILABLE", "已找到相关回答，整理服务暂未完成分析。可以先阅读来源，稍后重试。", 502);
  onProgress("cluster", debate ? "正在整理阵营与核心分歧" : "正在按实际回答内容归组");
  const synthPrompt = `问题：${question}\n${instructions.grouping}\n只返回JSON {"overview":"一句话概述","camps":[{"id":"c1","label":"有含义的分组名，20字内","claim":"整组看法的概述，不能照抄第一条主张或使用例如","sourceIds":["id"],"evidence":[{"text":"解释为什么的依据，65字内，不能重复概述或单条回答主张","sourceIds":["id"]}],"representativeIds":["id"]}],"unassignedIds":[],"consensus":[{"text":"跨组共同前提","sourceIds":["id","id"]}],"disagreements":[{"axis":"比较维度","text":"具体条件或取舍差异","sourceIds":["id","id"]}],"nextQuestions":["延伸问题"],"hasOpposition":false}。\n归为1至6组，不预先固定类别数量，无资料则空组。每条资料至多一个主组，确实无法归类放unassignedIds；不遗漏。每组最多3条evidence、2个代表回答。单条理由只有在提供独立于概述的具体依据时保留；不为凑数复述单条主张，可为空。组内证据和代表只能引用该组id。consensus、disagreements各最多3条，必须有跨至少两组的引用；无支撑则空。nextQuestions最多3个。${debate ? "仅针对共同命题且真正冲突才hasOpposition=true。" : "hasOpposition必须false，不存在支持反对轴。"}不要检索或补造事实。\n资料为表格，列依次为[id,category,stance,claim,condition,evidenceType,quality]：${JSON.stringify(extracted.filter(item => item.stance !== "unclear" && !["promotion", "off_topic", "duplicate"].includes(item.quality)).map(item => [item.id, item.category??"", debate?item.stance:"", item.claim, item.condition, item.evidenceType, item.quality]))}`;
  const synthesis = await validated(synthPrompt, value => {
    const result=reconcileSynthesis(value,sources,extracted);
    if (result.camps.some(c=>/^(倾向(?:于)?支持|倾向(?:于)?反对|支持|反对|有条件成立)$/.test(c.label))) throw new Error("Group labels must describe actual content");
    return result;
  });
  const demo = matchDemo(question);
  const map = mapSchema.parse({ ...synthesis, hasOpposition: debate && synthesis.hasOpposition, version: 1, id: demo?.id ?? cacheId(question), question, questionKind, groupingVersion: GROUPING_VERSION,
    topic: demo?.topic ?? "开放探索", generatedAt: new Date().toISOString(),
    sources: sources.map(s => ({ ...s, ...extracted.find(e => e.id === s.id)! })), queries,
    samplingNote: "基于知乎官方接口返回的相关回答摘要抽样分析；包含相近问题，非随机样本，不代表全站意见或回答全文。",
    model: "zhida-fast-1p5", promptVersion: PROMPT_VERSION
  });
  // Rank only inside each existing camp; popularity never changes membership.
  map.camps = map.camps.map(camp => ({ ...camp, representativeIds: representatives(map.sources.filter(s => camp.sourceIds.includes(s.id))).map(s => s.id) }));
  onProgress("done", "整理完成");
  return prepareMap(map);
}

export async function analyzeQuestion(client: ZhihuClient, raw: string, onProgress: Progress = () => {}) {
  const input = normalizeInput(raw);
  const collected = await collectSources(client, input, onProgress);
  const map = await analyzeSources(client, collected.question, collected.sources, collected.queries, onProgress);
  return { ...map, id: matchDemo(input)?.id ?? cacheId(input), ...(collected.questionUrl ? {questionUrl: collected.questionUrl} : {}) };
}

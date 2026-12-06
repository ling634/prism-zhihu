import { cacheId } from "../input";
import { classifyQuestion, GROUPING_VERSION } from "../question";
import { contentCamps, meaningfulLabel, prepareMap } from "../grouping";
import { representatives } from "../ranking";
import { mapSchema, type AnalyzedSource, type Extraction, type PrismMap, type Source } from "../types";
import { validateExtractions, validateSynthesis } from "./pipeline";

function topic(item: Extraction): string {
  if (/岗位|招聘|应聘|受雇|雇主|面试|求职|技术栈/.test(item.claim)) return "远程工作";
  if (/接单|客户|自由职业|自雇|自媒体|内容变现|独立开发|维护费|月费|咨询/.test(item.claim)) return "自主收入";
  if (/旅居|居住|城市|迁移|住宿|目的地|签证|生活成本|地理套利/.test(item.claim)) return "旅居安排";
  return "准备与风险";
}

// A readable fallback uses only completed, grounded extractions. It invents no
// consensus or argument and never turns an unprocessed source into a stance.
export function buildPartialMap(question: string, sources: Source[], items: Extraction[], queries: string[], version: string): PrismMap | null {
  const valid = new Map<string, Extraction>();
  for (const source of sources) {
    const candidates = items.filter(item => item.id === source.id && item.quality !== "unreviewed");
    if (candidates.length !== 1) continue;
    try { valid.set(source.id, validateExtractions({items:candidates},[source])[0]); } catch { /* remains pending */ }
  }
  const analyzed: AnalyzedSource[] = sources.map(source => ({...source, ...(valid.get(source.id) ?? {
    id:source.id, stance:"unclear" as const, claim:"", condition:"", evidenceType:"none" as const, quote:"", quality:"unreviewed" as const, qualityReason:"这条摘要还在等待整理。"
  })}));
  const usable = analyzed.filter(item => item.stance !== "unclear" && !["promotion","off_topic","duplicate","unreviewed"].includes(item.quality));
  if (!usable.length) return null;
  const method = classifyQuestion(question) === "method";
  const kind = classifyQuestion(question);
  if (kind !== "debate" && !method) {
    const grouped=contentCamps(analyzed,question,kind);
    return prepareMap(mapSchema.parse({...grouped,overview:grouped.camps.length?`已整理出${grouped.camps.map(c=>`「${c.label}」`).join("、")}等判断。`:"已取得回答，明确类别尚待整理。",
      consensus:[],disagreements:[],nextQuestions:[],hasOpposition:false,version:1,id:cacheId(question),question,questionKind:kind,groupingVersion:GROUPING_VERSION,
      topic:kind==="classification"?"分类与口径":"判断与条件",generatedAt:new Date().toISOString(),queries,analysisStatus:"partial",pendingCount:sources.length-valid.size,groupingMode:"content_rules",
      samplingNote:"按已完成摘要中的明确表达归组；没有明确类别的回答保留未归类。",model:"zhida-fast-1p5",promptVersion:version}));
  }
  const groups = new Map<string, AnalyzedSource[]>();
  for (const item of usable) {
    const label = method ? item.category || (/数字游民|远程|自由职业/.test(question) ? topic(item) : item.claim.split(/[，。；]/)[0].slice(0,24)) : item.stance === "support" ? "倾向支持" : item.stance === "oppose" ? "倾向反对" : "有条件成立";
    groups.set(label,[...(groups.get(label) ?? []),item]);
  }
  const camps = [...groups].slice(0,6).map(([label,members],index) => ({id:`c${index+1}`,label:meaningfulLabel(label,members,kind),
    claim:`例如：${members[0].claim}`,sourceIds:members.map(item=>item.id),
    evidence:members.filter(item=>item.quality==="substantive"&&item.claim).slice(0,3).map(item=>({text:item.claim,sourceIds:[item.id]})),
    representativeIds:representatives(members).map(item=>item.id)}));
  const assigned=new Set(camps.flatMap(c=>c.sourceIds));
  const synthesis = validateSynthesis({overview:`已整理的内容涉及${camps.map(c=>c.label).join("、")}。`,camps,unassignedIds:usable.filter(s=>!assigned.has(s.id)).map(s=>s.id),consensus:[],disagreements:[],nextQuestions:[],
    hasOpposition:!method && usable.some(item=>item.stance==="support") && usable.some(item=>item.stance==="oppose")},sources,analyzed);
  return prepareMap(mapSchema.parse({...synthesis,version:1,id:cacheId(question),question,questionKind:kind,groupingVersion:GROUPING_VERSION,topic:method?"方法与路径":"开放探索",
    generatedAt:new Date().toISOString(),sources:analyzed,queries,analysisStatus:"partial",pendingCount:sources.length-valid.size,groupingMode:method?"topic_rules":"stance_rules",
    samplingNote:"基于本次取得的公开摘要片段。当前仅按已完成的逐条抽取归组；尚未整理的摘要保留可读，不计入占比。",model:"zhida-fast-1p5",promptVersion:version}));
}

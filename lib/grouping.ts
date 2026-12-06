import { GROUPING_VERSION, classifyQuestion, displayQuestion, questionKindOf, type QuestionKind } from "./question";
import { distinctArguments } from "./reading";
import { representatives } from "./ranking";
import type { AnalyzedSource, Camp, PrismMap } from "./types";

const genericLabel = /^(?:倾向于?支持|倾向于?反对|倾向支持|倾向反对|支持|反对|有条件成立|有条件|conditional|support|oppose)$/i;
export function meaningfulLabel(label: string, sources: AnalyzedSource[], kind: QuestionKind) {
  if (!genericLabel.test(label.trim())) return label;
  const claim = sources.find(s=>s.quality==="substantive" && s.claim)?.claim || sources.find(s=>s.claim)?.claim;
  if (!claim) return "尚待明确的看法";
  const direction = kind === "debate" ? /反对|oppose/.test(label) ? "反对：" : /支持|support/.test(label) ? "支持：" : "有条件：" : "";
  return `${direction}${claim.split(/[，。；]/)[0].slice(0, 30-direction.length)}`;
}

// This is a conservative compatibility path for already extracted material.
// New model extraction supplies category explicitly. No old stance is used as
// a category; absent or negated category statements remain unassigned.
export function explicitCategory(claim: string, question: string, supplied?: string): string | undefined {
  const category = supplied?.trim();
  if (category && !genericLabel.test(category) && !/^(未知|不明|未分类|unclear)$/.test(category)) return category;
  if (/无法(?:判断|确定)|未给出.*(?:等级|类别|结论)|富裕与否|是否富裕/.test(claim)) return;
  if (/标准|划分|区分/.test(question)) {
    if (/财富韧性|多维|多个.*标准/.test(claim)) return "多维划分";
    if (/劳动收入|资本收入|收入来源/.test(claim)) return "收入来源";
    if (/资产.*门槛|资产.*层级|资产.*切分/.test(claim)) return "资产门槛";
  }
  if (/水平|阶层|档次|年薪|收入/.test(question)) {
    const positive=claim.replace(/(?:不算|不是|并非|并不|非)(?:很|一个|是|属于|算)?(?:富裕|富有|富人|中产|普通)/g,"");
    if (/富裕|富有|富豪|隐形富|千万资产|高收入家庭/.test(positive)) return "富裕";
    if (/中产.{0,5}(?:往上|以上)/.test(positive)) return "中产以上";
    if (/中产/.test(positive)) return "中产";
    if (/高于普通|远超普通|超出普通|高配生活|水平偏高|较高水平|高于.{0,12}多数|高于当时普通|难达到其水平|生活天花板/.test(claim)) return "高于普通，未定等级";
    if (/很普通|就很普通|生活.{0,8}普通|普通家庭水平/.test(positive) && !/不普通|并不普通|非普通|不是普通|不是很普通|高于普通|超出普通/.test(claim)) return "普通";
  }
  // For other domains, preserve a literal, explicit classification phrase.
  const match = claim.match(/(?:属于|归为|归属|算作|划为)[「“]?([^，。；」”]{2,14})/);
  return match && !genericLabel.test(match[1]) ? match[1] : undefined;
}

function overview(label: string, members: AnalyzedSource[], kind: QuestionKind) {
  const conditions = [...new Set(members.map(s=>s.condition.trim()).filter(s=>s && !/^(未知|不明)$/.test(s)))];
  const scope = conditions.slice(0,2).map(s=>s.replace(/^(?:以|基于|适用于|取决于|仅限)/,"").replace(/为(?:参照|衡量标准|标准)$/,""));
  const subject = kind === "classification" ? `这组回答将讨论对象判断为「${label}」` : `这组看法围绕「${label.replace(/^(?:支持|反对|有条件)：/,"")}」展开`;
  return `${subject}${scope.length ? `，比较口径包括${scope.join("；")}。` : "；摘要未给出共同的适用条件。"}`.slice(0,220);
}

function sharedReasons(members: AnalyzedSource[]): Camp["evidence"] {
  const themes = [
    {pattern:/房产|房价|住房|房子|四室|居住空间/,text:"住房空间或房产价值，是这些回答比较家庭条件的依据。"},
    {pattern:/工资|薪资|稿费|收入/,text:"职业收入与当时收入水平的对比，是这些回答判断生活层级的依据。"},
    {pattern:/饮食|面包|湿纸巾|消费|日常配置/,text:"日常消费和用品的差异，被这些回答用来与普通家庭作比较。"}
  ];
  return themes.flatMap(theme=>{
    const ids=members.filter(s=>s.quality==="substantive" && theme.pattern.test(`${s.claim} ${s.condition}`)).map(s=>s.id);
    return ids.length>=2 ? [{text:theme.text,sourceIds:ids}] : [];
  }).slice(0,3);
}

export function contentCamps(sources: AnalyzedSource[], question: string, kind: QuestionKind) {
  const groups = new Map<string, AnalyzedSource[]>();
  const updated = sources.map(source=>{
    if (source.stance==="unclear" || ["unreviewed","promotion","off_topic","duplicate"].includes(source.quality)) return {...source,stance:"unclear" as const,category:undefined};
    const category = explicitCategory(source.claim,question,source.category);
    if (!category) return {...source,stance:"unclear" as const,category:undefined};
    const member={...source,stance:"descriptive" as const,category};
    groups.set(category,[...(groups.get(category)??[]),member]);return member;
  });
  // A missing class is more honest than cramming a seventh class into a side.
  const camps = [...groups].slice(0,6).map(([label,members],index):Camp=>({
    id:`category-${index+1}`,label,claim:overview(label,members,kind),sourceIds:members.map(s=>s.id),
    evidence:sharedReasons(members),representativeIds:representatives(members).map(s=>s.id)
  }));
  const assigned=new Set(camps.flatMap(c=>c.sourceIds));
  return {sources:updated,camps,unassignedIds:updated.filter(s=>!assigned.has(s.id)).map(s=>s.id)};
}

export function prepareMap(map: PrismMap): PrismMap {
  const kind = questionKindOf(map), question=displayQuestion(map);
  let result={...map,questionKind:kind,groupingVersion:GROUPING_VERSION};
  if (map.groupingVersion !== GROUPING_VERSION && (kind === "classification" || (kind === "comparison" || kind === "unknown") && map.camps.some(c=>genericLabel.test(c.label)))) {
    const grouped=contentCamps(map.sources,question,kind);
    result={...result,...grouped,hasOpposition:false,consensus:[],disagreements:[],groupingMode:"content_rules",
      overview:grouped.camps.length ? `回答中的判断包括${grouped.camps.map(c=>`「${c.label}」`).join("、")}，具体参照口径各有不同。` : "这些摘要尚不足以确定明确类别，可先阅读回答。"};
  }
  const camps=result.camps.map(camp=>{
    const members=result.sources.filter(s=>camp.sourceIds.includes(s.id));
    const label=meaningfulLabel(camp.label,members,kind);
    const claim=/^(?:例如|比如)[：:]/.test(camp.claim) || genericLabel.test(camp.label) ? overview(label,members,kind) : camp.claim;
    const next={...camp,label,claim};
    return {...next,evidence:distinctArguments(next,members)};
  });
  return {...result,camps,hasOpposition:kind==="debate" && result.hasOpposition};
}

export function canReuseExtraction(question: string, item: {stance:string;category?:string}) {
  const kind=classifyQuestion(question);
  return kind==="debate" ? ["support","oppose","conditional","unclear"].includes(item.stance) :
    kind==="method" ? ["approach","unclear"].includes(item.stance) : ["descriptive","unclear"].includes(item.stance);
}

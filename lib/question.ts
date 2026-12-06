import type { PrismMap } from "./types";

export const GROUPING_VERSION = "prism-question-groups-v4";
export type QuestionKind = "debate" | "classification" | "method" | "comparison" | "unknown";

export function classifyQuestion(question: string): QuestionKind {
  // Resolve classification and concrete alternatives before superficial stance words.
  if (/(算不算.*(?:中产|富裕|普通|阶层|水平)|算.*(?:水平|阶层|档次)|什么水平|什么档次|什么阶层|属于.*(?:哪|什么|水平|类)|归为|归属.*类|区分标准|分类标准|什么是|指的是什么)/.test(question)) return "classification";
  if (/(先.+还是|应该先.+还是)/.test(question)) return "method";
  if (/(该不该|应不应该|是否应该|应该.+吗|是否支持|支不支持|支持.+吗|是否同意|同不同意|同意.+吗|好不好|值不值|有没有必要|是否有必要|是否值得|利弊|优缺点|孰优孰劣)/.test(question)) return "debate";
  if (/(会.*取代|会不会|能否取代|是否会|伤.*膝|为什么|为何|原因|如何看待|怎么看待|怎么看|怎么评价|如何评价|如何理解|怎么理解)/.test(question)) return "comparison";
  if (/是什么/.test(question)) return "classification";
  if (/(怎么|如何|怎样|咋|怎么办|入门|教程|攻略|步骤|路线|路径|解决方案|实施方案|从哪开始|从何开始|从何入手|从哪入手|能做什么|可以做什么|做哪些工作)/.test(question) ||
    /(?:成为|实现|学习|转行|准备|提升|改善|解决|开始|入行).*(?:需要什么|需要哪些|要什么|要哪些|有什么方法|有哪些方法|有什么途径|有哪些途径)/.test(question) ||
    /(?:需要|必备|具备|有哪些|有什么|有何|求).*(?:准备|技能|能力|条件|方法|办法|途径|方案|步骤|渠道|方式|建议)/.test(question) ||
    /(?:成为|实现|转行|开始).*(?:前提|条件|准备|步骤|门槛|要求|建议)/.test(question)) return "method";
  return "unknown";
}

export function cleanQuestionTitle(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const title = value.trim().replace(/\s*[-–]\s*知乎\s*$/, "");
  if (title.length < 3 || title.length > 240 || /https?:\/\//i.test(title) || ["相关知乎问题", "来自指定知乎问题", "这个知乎问题"].includes(title)) return;
  return title;
}

export function originalQuestionUrl(map: PrismMap): string | undefined {
  if (map.questionUrl) return map.questionUrl;
  return /^https:\/\/www\.zhihu\.com\/question\/\d+$/.test(map.question) ? map.question : undefined;
}

export function displayQuestion(map: PrismMap): string {
  const title = cleanQuestionTitle(map.question);
  if (title) return title;
  const url = originalQuestionUrl(map);
  const sourceTitle = map.sources.find(s => s.questionUrl === url && cleanQuestionTitle(s.questionTitle));
  return sourceTitle ? cleanQuestionTitle(sourceTitle.questionTitle)! : "这个知乎问题";
}

export function questionKindOf(map: PrismMap): QuestionKind {
  if (map.groupingVersion === GROUPING_VERSION && map.questionKind) return map.questionKind;
  const detected = classifyQuestion(displayQuestion(map));
  return detected === "unknown" && map.questionKind === "method" ? "method" : detected;
}

export function questionPresentation(kind: QuestionKind) {
  const method = kind === "method", debate = kind === "debate", classification = kind === "classification";
  return {
    chartTitle: debate ? "立场光谱" : method ? "路径光谱" : classification ? "分类光谱" : "观点光谱",
    readingTitle: debate ? "阵营阅读" : method ? "路径阅读" : "分组阅读",
    groupNoun: debate ? "阵营" : method ? "路径" : "分组",
    typeLabel: debate ? "立场讨论" : method ? "方法与方案" : classification ? "分类与口径" : kind === "comparison" ? "判断与条件" : "开放问题",
    note: kind === "comparison" ? "这道题主要比较判断与条件，按回答内容分组。" : kind === "unknown" ? "尚未明确题型，先按回答内容展示，不预设立场。" : ""
  };
}

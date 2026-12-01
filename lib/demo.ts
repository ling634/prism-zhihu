export const DEMOS = [
  { id: "gap-year", question: "大学生该不该休学一年去 gap year？", topic: "教育与成长", label: "停下来，会不会落后？", description: "一年时间，换一种可能。关于探索、机会成本与重新出发。", queries: ["大学生 休学 gap year", "大学生 gap year 反对 风险", "休学一年 间隔年 经历"] },
  { id: "ai-programmers", question: "AI 会取代程序员吗？", topic: "科技与工作", label: "工具的下一步，是同事？", description: "代码写得更快之后，人的价值会留在哪里？", queries: ["AI 会取代程序员吗", "AI 替代程序员 不会 软件工程", "AI 编程 程序员 失业 经验"] },
  { id: "running-knees", question: "每天跑步 5 公里伤膝盖吗？", topic: "健康与生活", label: "坚持的另一面，是损伤？", description: "同样是五公里，为什么有人更健康，有人却受伤？", queries: ["每天跑步 5 公里 伤膝盖", "跑步 五公里 膝盖 研究", "每天跑步 膝盖 损伤 经历"] }
] as const;
export const INTERESTS = ["教育与成长", "科技与工作", "健康与生活", "社会与文化", "消费与选择", "关系与自我"];
export function matchDemo(input: string) {
  const clean = input.toLowerCase().replace(/[\s？?！!，,。]/g, "");
  return DEMOS.find(d => d.id === input || d.question.toLowerCase().replace(/[\s？?！!，,。]/g, "") === clean);
}

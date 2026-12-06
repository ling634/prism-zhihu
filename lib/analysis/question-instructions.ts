import type { QuestionKind } from "../question";

export function analysisInstructions(kind: QuestionKind) {
  if (kind === "debate") return {
    stance:"support或oppose或conditional或unclear", task:"不同主张与适用条件", progress:"立场与理由",
    grouping:"立场题：先明确支持或反对的共同命题，再按真实主张分组。名称必须有含义，例如反对：多数人不该gap；禁止只写倾向支持、倾向反对、有条件成立。",
    category:"可留空；不同立场必须针对同一个命题"
  };
  if (kind === "method") return {
    stance:"approach或unclear",task:"具体做法、准备条件和风险",progress:"路径与条件",
    grouping:"方法路径图：按做法、策略或准备方案分组，写清适合谁、门槛和风险，不分支持反对，hasOpposition为false。不同步骤可以互补，不伪装成对立。",
    category:"给做法起一个简短、具体的名称，不使用数字游民等其他领域的预设组名"
  };
  return {
    stance:"descriptive或unclear",task:kind==="classification"?"实际类别判断、划分口径和适用条件":"实际判断、解释与成立条件",progress:"回答与分类依据",
    grouping:kind==="classification"?
      "分类题，生成类别分布：按回答里实际给出的类别、等级或定义口径聚类；类别由内容长出来，不预设三档。不使用支持、反对或有条件成立。不同划分标准须说明口径，不把一个回答拆入多组凑比例，hasOpposition=false。":
      "事实、预测或尚未明确类型的边界题：按实际判断、解释或比较条件生成中性回答分布。预测会发生不等于赞成发生；不同对象或前提不直接视为对立。禁止支持反对轴，hasOpposition=false。",
    category:kind==="classification"?"回答明确给出的类别或划分标准，简短命名；没给类别则留空并用unclear，不从支持反对猜类别":"实际结论或解释的短名；无法判断留空"
  };
}

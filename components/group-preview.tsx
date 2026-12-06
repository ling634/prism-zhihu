"use client";

import { ArrowRight, X } from "lucide-react";
import type { Camp } from "@/lib/types";
import { questionPresentation, type QuestionKind } from "@/lib/question";

export function GroupPreview({selected,kind,onEnter,onDismiss}:{
  selected?:{camp:Camp;index:number;count:number};kind:QuestionKind;onEnter:(camp:Camp)=>void;onDismiss:()=>void;
}) {
  const labels=questionPresentation(kind);
  return <div className="spectrum-preview-slot"><div className={`spectrum-preview ${selected?`color-${selected.index%6} has-selection`:""}`} aria-live="polite">
    {selected?<><button className="icon-button preview-close" aria-label="收起预览" onClick={onDismiss}><X size={16}/></button><div className="preview-copy"><span className="preview-eyebrow">{labels.groupNoun} {String(selected.index+1).padStart(2,"0")} · {selected.count} 条摘要</span><h3>{selected.camp.label}</h3><p>{selected.camp.claim}</p></div><div className="preview-action"><button className="button primary" onClick={()=>onEnter(selected.camp)}>进入这个{labels.groupNoun}<ArrowRight size={17}/></button><small>再点一次当前色带，也可进入</small></div></>:
      <p className="preview-empty">{kind==="classification"?"点一个类别，先看看判断依据。":kind==="method"?"点一种颜色，先看看这条路径怎么走。":kind==="debate"?"点一种颜色，先看看他们为什么这样想。":"点一种看法，先看看具体条件。"}<span>再点一次，进入阅读</span></p>}
  </div></div>;
}

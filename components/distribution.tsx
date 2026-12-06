"use client";

import type { Camp, PrismMap } from "@/lib/types";
import { questionKindOf, questionPresentation } from "@/lib/question";
import { percentageShares, type sampleView } from "@/lib/view-state";
import { GroupPreview } from "./group-preview";

export function Distribution({map,sample,focus,onSelect,onEnter,onDismiss}:{
  map:PrismMap;sample:ReturnType<typeof sampleView>;focus:string;onSelect:(camp:Camp)=>void;onEnter:(camp:Camp)=>void;onDismiss:()=>void;
}) {
  const kind=questionKindOf(map),labels=questionPresentation(kind);
  const shares=percentageShares(map.camps.map(c=>sample.counts.get(c.id)??0));
  const groups=sample.active.map(camp=>({camp,index:map.camps.indexOf(camp),count:sample.counts.get(camp.id)??0}));
  return <section className="distribution-panel spectrum-panel" aria-label={labels.chartTitle}>
    <div className="panel-heading"><h2>{labels.chartTitle}</h2><span className="subtle">{sample.stats.counted} 条摘要 · {groups.length} 类看法</span></div>
    <div className="distribution-list">{groups.map(group=><button key={group.camp.id} className={`distribution-item legend-item color-${group.index%6}`} aria-pressed={focus===group.camp.id} aria-label={`${group.camp.label}，${shares[group.index]}%，${group.count} 条摘要`} onClick={()=>onSelect(group.camp)}>
      <span className="distribution-name"><span className="legend-dot"/><b>{group.camp.label}</b><strong>{shares[group.index]}%</strong></span>
      <span className="distribution-track" aria-hidden="true"><span style={{width:`${shares[group.index]}%`}}/></span>
      <span className="distribution-count">{group.count} 条摘要</span>
    </button>)}</div>
    <GroupPreview selected={groups.find(g=>g.camp.id===focus)} kind={kind} onEnter={onEnter} onDismiss={onDismiss}/>
    <p className="distribution-footnote">占比按本次已归类的摘要计算</p>
  </section>;
}

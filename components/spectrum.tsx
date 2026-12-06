"use client";

import { useId, type KeyboardEvent } from "react";
import { ArrowUpRight } from "lucide-react";
import type { Camp, PrismMap } from "@/lib/types";
import { questionKindOf, questionPresentation } from "@/lib/question";
import { percentageShares, spectrumSectors, type sampleView } from "@/lib/view-state";
import { GroupPreview } from "./group-preview";

type Sample = ReturnType<typeof sampleView>;
export function Spectrum({ map, sample, focus, onSelect, onEnter, onConsensus, onDismiss }: {
  map: PrismMap; sample: Sample; focus: string; onSelect: (camp: Camp) => void; onEnter: (camp: Camp) => void; onConsensus: () => void; onDismiss: () => void;
}) {
  const gradientId = useId().replaceAll(":", "");
  const kind = questionKindOf(map), method = kind === "method", debate = kind === "debate", labels = questionPresentation(kind);
  const shares = percentageShares(map.camps.map(camp => sample.counts.get(camp.id) ?? 0));
  const groups = sample.active.map(camp => {
    const sources = sample.sources.filter(source => camp.sourceIds.includes(source.id) && source.stance !== "unclear");
    const position = sources.reduce((sum, source) => sum + (source.stance === "support" ? 1 : source.stance === "oppose" ? -1 : 0), 0) / Math.max(1, sources.length);
    const index = map.camps.indexOf(camp);
    return { camp, position, index, count: sources.length, share: shares[index] };
  }).sort((a, b) => debate ? b.position - a.position || a.index - b.index : a.index - b.index);
  const sectors = spectrumSectors(groups.map(group => group.count));
  const selected = groups.find(group => group.camp.id === focus);
  const activate = (event: KeyboardEvent<SVGPathElement>, camp: Camp) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(camp); }
  };
  return <section className="spectrum-panel" aria-label={labels.chartTitle}>
    <div className="panel-heading"><h2>{labels.chartTitle}</h2><span className="subtle">{sample.stats.counted} 条摘要 · {groups.length} 种{method ? "路径" : "看法"}</span></div>
    <div className="spectrum-figure"><svg className="spectrum spectrum-fan" viewBox="0 0 700 505" fill="none" role="group" aria-label={`点击色带预览不同${labels.groupNoun}`}>
      <defs>
        <linearGradient id={`${gradientId}-glass`} x1="285" y1="82" x2="400" y2="205" gradientUnits="userSpaceOnUse"><stop stopColor="#fff"/><stop offset=".48" stopColor="#e0e7f1" stopOpacity=".6"/><stop offset="1" stopColor="#a9bbd2" stopOpacity=".5"/></linearGradient>
        <filter id={`${gradientId}-glow`}><feGaussianBlur stdDeviation="4"/></filter>
        {groups.map((group, i) => <linearGradient key={group.camp.id} className={`color-${group.index % 6}`} style={{color:"var(--camp)"}} id={`${gradientId}-${group.camp.id}`} x1="350" y1="195" x2={sectors[i].label.x} y2="465" gradientUnits="userSpaceOnUse"><stop stopColor="currentColor" stopOpacity=".12"/><stop offset=".6" stopColor="currentColor" stopOpacity=".72"/><stop offset="1" stopColor="currentColor" stopOpacity=".2"/></linearGradient>)}
      </defs>
      <g className="fan-incident"><path d="M350 -15V165" stroke="#cbd8ec" strokeWidth="12" filter={`url(#${gradientId}-glow)`}/><path d="M350 -15V165" stroke="#a1b3cd" strokeWidth="1.5"/></g>
      <g className="fan-glass"><path d="M350 82 418 192H282Z" fill={`url(#${gradientId}-glass)`} stroke="#7389a8" strokeWidth="1.2"/><path d="M350 82 379 181 418 192M379 181 282 192M350 163V195" stroke="white" strokeWidth="1.5"/></g>
      <g className="fan-bands">{groups.map((group, index) => <g key={group.camp.id} className={`fan-group color-${group.index % 6} ${focus === group.camp.id ? "selected" : focus !== "all" ? "unfocused" : ""}`}>
        <path className="spectrum-node" d={sectors[index].path} fill={`url(#${gradientId}-${group.camp.id})`} role="button" tabIndex={0} aria-label={`${group.camp.label}，${group.share}%，${group.count} 条摘要`} aria-pressed={focus === group.camp.id} onClick={() => onSelect(group.camp)} onKeyDown={event => activate(event, group.camp)}><title>{`${group.camp.label} · ${group.share}%`}</title></path>
      </g>)}</g>
      <circle cx="350" cy="194" r="4" fill="white"/>
    </svg>{groups.map((group,index) => group.share >= 9 && <span key={group.camp.id} className="fan-value" aria-hidden="true" style={{left:`${sectors[index].label.x / 7}%`,top:`${sectors[index].label.y / 5.05}%`}}>{group.share}%</span>)}</div>
    {debate && map.hasOpposition && <div className="spectrum-axis"><span>倾向支持</span><span>倾向反对</span></div>}
    {method && <div className="spectrum-axis is-method">不同路径，各有条件</div>}
    <div className="spectrum-key">{groups.map(group => <button key={group.camp.id} className={`legend-item color-${group.index % 6}`} onClick={() => onSelect(group.camp)} aria-pressed={focus === group.camp.id}><span className="legend-dot"/><span><b>{group.camp.label}</b></span><strong>{group.share}%</strong></button>)}</div>
    <GroupPreview selected={selected} kind={kind} onEnter={onEnter} onDismiss={onDismiss}/>
    <div className="spectrum-footnote"><span>面积按本次归类的摘要计算</span>{sample.consensus.length > 0 && <button className="text-button" onClick={onConsensus}>{method ? "共同准备" : "他们也有交集"}<ArrowUpRight size={13}/></button>}</div>
    {!groups.length && <p className="empty-inline">当前筛选没有可归类摘要，请放宽条件。</p>}
  </section>;
}

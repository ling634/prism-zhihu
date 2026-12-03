"use client";

import type { KeyboardEvent } from "react";
import type { Camp, PrismMap } from "@/lib/types";
import { percentageShares, spectrumGeometry, type sampleView } from "@/lib/view-state";

type Sample = ReturnType<typeof sampleView>;
export function Spectrum({ map, sample, focus, onSelect, onConsensus }: {
  map: PrismMap; sample: Sample; focus: string; onSelect: (camp: Camp) => void; onConsensus: (index: number) => void;
}) {
  const shares = percentageShares(map.camps.map(c => sample.counts.get(c.id) ?? 0));
  function pointsFor(mobile: boolean) { return sample.active.map((camp, i) => {
    const sources = sample.sources.filter(s => camp.sourceIds.includes(s.id) && s.stance !== "unclear");
    const support = sources.filter(s => s.stance === "support").length;
    const oppose = sources.filter(s => s.stance === "oppose").length;
    const position = sources.length ? (support - oppose) / sources.length : 0;
    // Positions are a semantic barycentre, never embeddings or measured distance.
    return { camp, sources, support, oppose, conditional: sources.length - support - oppose,
      ...spectrumGeometry(i, sample.active.length, position, sources.length / Math.max(1, sample.stats.counted), mobile),
      color: map.camps.indexOf(camp) % 4, share: shares[map.camps.indexOf(camp)] };
  });
  }
  const activate = (event: KeyboardEvent<SVGGElement | SVGPathElement>, fn: () => void) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); fn(); }
  };
  const points = pointsFor(false);
  function drawing(mobile: boolean) {
    const points = pointsFor(mobile);
    const chartHeight = mobile ? 650 : 140 + Math.max(1, points.length) * 130;
  const connections = sample.consensus.flatMap((item, index) => {
    const members = points.filter(p => item.sourceIds.some(id => p.camp.sourceIds.includes(id)));
    return members.slice(1).map(point => ({ a: members[0], b: point, index }));
  });
    return <svg className={`spectrum ${mobile ? "spectrum-mobile" : "spectrum-desktop"}`} viewBox={mobile ? "0 0 340 650" : `0 0 700 ${chartHeight}`} role="group" aria-label="阵营语义位置与共识连线">
      <defs><linearGradient id={`spectrum-axis-${mobile ? "mobile" : "desktop"}`} gradientUnits="userSpaceOnUse" x1={mobile ? 30 : 145} y1={mobile ? 100 : 45} x2={mobile ? 30 : 555} y2={mobile ? 550 : 45}><stop stopColor="#3568db"/><stop offset=".5" stopColor="#878ba3"/><stop offset="1" stopColor="#ba562e"/></linearGradient></defs>
      {mobile ? <><path className="axis-line" stroke={`url(#spectrum-axis-${mobile ? "mobile" : "desktop"})`} d="M30 100V550"/><text className="axis-label" x="16" y="70">倾向反对</text><text className="axis-label" x="16" y="325" transform="rotate(-90 16 325)">有条件成立</text><text className="axis-label" x="16" y="591">倾向支持</text></> : <>
        <path className="axis-line" stroke={`url(#spectrum-axis-${mobile ? "mobile" : "desktop"})`} d="M145 45H555"/><path className="guide" d={`M145 65V${chartHeight-30}M350 65V${chartHeight-30}M555 65V${chartHeight-30}`}/>
        <text className="axis-label" x="145" y="25" textAnchor="middle">倾向反对</text><text className="axis-label" x="350" y="25" textAnchor="middle">有条件成立</text><text className="axis-label" x="555" y="25" textAnchor="middle">倾向支持</text>
      </>}
      {connections.map(({ a, b, index }, i) => <path key={`${index}-${i}`} className="consensus-edge" d={`M${a.x} ${a.y} Q${mobile ? 292 : 665} ${(a.y + b.y) / 2} ${b.x} ${b.y}`} fill="none" role="button" tabIndex={0} aria-label={`查看共识：${sample.consensus[index].text}`} onClick={() => onConsensus(index)} onKeyDown={e => activate(e, () => onConsensus(index))}><title>{sample.consensus[index].text}</title></path>)}
      {points.map(p => <g key={p.camp.id} className={`spectrum-node color-${p.color} ${focus !== "all" && focus !== p.camp.id ? "unfocused" : ""} ${focus === p.camp.id ? "selected" : ""}`} role="button" tabIndex={0} aria-label={`${p.camp.label}，${p.sources.length}/${sample.stats.counted} 条，${p.share}%`} aria-pressed={focus === p.camp.id} onClick={() => onSelect(p.camp)} onKeyDown={e => activate(e, () => onSelect(p.camp))}>
        <circle className="node-hit" cx={p.x} cy={p.y} r={Math.max(30, p.radius + 8)}/><circle className="node-halo" cx={p.x} cy={p.y} r={p.radius + 7}/><circle className="node-disc" cx={p.x} cy={p.y} r={p.radius}/>
        <text className={`node-value ${p.radius<16?"small-node":""}`} x={p.x} y={p.radius<16?p.y-p.radius-9:p.y+6} textAnchor="middle">{p.share}%</text>
        <text className="node-index" x={mobile ? p.x : 30} y={mobile ? p.y + p.radius + 27 : p.y - 5} textAnchor={mobile ? "middle" : "start"}>{String(p.color + 1).padStart(2, "0")} · {p.sources.length}/{sample.stats.counted}</text>
        {!mobile && <text className="node-name" x={p.x>350?p.x-p.radius-15:p.x+p.radius+15} y={p.y-4} textAnchor={p.x>350?"end":"start"}><tspan x={p.x>350?p.x-p.radius-15:p.x+p.radius+15}>{p.camp.label.slice(0,14)}</tspan>{p.camp.label.length>14&&<tspan x={p.x>350?p.x-p.radius-15:p.x+p.radius+15} dy="16">{p.camp.label.slice(14)}</tspan>}</text>}
      </g>)}
    </svg>;
  }
  return <section className="spectrum-panel" aria-label="立场光谱">
    <div className="panel-heading"><span className="instrument-label">立场光谱</span><span className="subtle">节点面积 = 摘要占比</span></div>
    <p className="spectrum-proposition">针对命题：{map.question}</p>
    {drawing(false)}{drawing(true)}
    <p className="map-caption">语义示意，非测量距离。位置来自摘要立场；非立场方向仅为避让。虚线连接有来源支持的共识。</p>
    <div className="spectrum-key">{points.map(p => <button key={p.camp.id} className={`legend-item color-${p.color}`} onClick={() => onSelect(p.camp)} aria-pressed={focus === p.camp.id}><span className="legend-dot"/><span><b>{p.color + 1}. {p.camp.label}</b><small>{p.oppose} 反对 · {p.conditional} 有条件 · {p.support} 支持</small></span><strong>{p.sources.length}/{sample.stats.counted}</strong></button>)}</div>
    {!points.length && <p className="empty-inline">当前条件下没有可归组摘要。请放宽筛选。</p>}
  </section>;
}

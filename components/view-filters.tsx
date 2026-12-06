"use client";

import { useState } from "react";
import { ChevronDown, RotateCcw, SlidersHorizontal } from "lucide-react";
import { EVIDENCE_LABELS, type PrismMap } from "@/lib/types";
import { questionKindOf } from "@/lib/question";
import type { ViewState } from "@/lib/view-state";

export function ViewFilters({ map, state, change, reset }: { map: PrismMap; state: ViewState; change: (patch: Partial<ViewState>) => void; reset: () => void }) {
  const [open, setOpen] = useState(false);
  const method = questionKindOf(map) === "method";
  const applied = state.time !== "all" || state.evidence !== "all" || state.evidenceOnly || !state.clean;
  return <div className={`filter-container ${open ? "is-open" : ""}`}>
    <button className="filter-toggle" aria-label={method ? "筛选路径" : "筛选观点"} aria-expanded={open} aria-controls="view-filters" onClick={() => setOpen(value => !value)}><SlidersHorizontal size={16}/>{method ? "筛选路径" : "筛选观点"}{applied && <span className="filter-applied">已筛选</span>}<ChevronDown size={16}/></button>
    <section id="view-filters" className="filters" aria-label="内容筛选" hidden={!open}>
      <label>聚焦{method ? "路径" : "阵营"}<select aria-label={method ? "按路径筛选" : "按阵营筛选"} value={state.camp} onChange={event => change({ camp: event.target.value })}><option value="all">全部{method ? "路径" : "阵营"}</option>{map.camps.map(camp => <option key={camp.id} value={camp.id}>{camp.label}</option>)}</select></label>
      <label>时间<select aria-label="按时间筛选" value={state.time} onChange={event => change({ time: event.target.value as ViewState["time"] })}><option value="all">全部时间</option><option value="year">采样前一年内</option><option value="older">更早的回答</option><option value="unknown">时间未知</option></select></label>
      <label>论据<select aria-label="按论据类型筛选" value={state.evidence} onChange={event => change({ evidence: event.target.value })}><option value="all">全部论据类型</option>{Object.entries(EVIDENCE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="checkbox-label"><input type="checkbox" checked={state.evidenceOnly} onChange={event => change({ evidenceOnly: event.target.checked })}/>只看有论据的</label>
      <button className={`toggle-control ${state.clean ? "on" : ""}`} role="switch" aria-checked={state.clean} aria-label="去水过滤" onClick={() => change({ clean: !state.clean })}><span className="toggle-track"><span/></span>去水</button>
      <button className="icon-button" aria-label="重置筛选" onClick={reset}><RotateCcw size={18}/></button>
    </section>
  </div>;
}

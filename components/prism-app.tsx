"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, BookOpen, Check, ChevronDown, CircleHelp, ExternalLink, Layers3, Search, SlidersHorizontal, WifiOff, X } from "lucide-react";
import { DEMOS, INTERESTS } from "@/lib/demo";
import { EVIDENCE_LABELS, QUALITY_LABELS, mapSchema, type AnalyzedSource, type Camp, type HotResponse, type MapResponse, type PrismMap } from "@/lib/types";
import { DEFAULT_VIEW, percentageShares, readView, sampleView, viewQuery, type ViewState } from "@/lib/view-state";
import { representatives, rankSources } from "@/lib/ranking";
import { SearchBox, QuestionAction, ContinueAnalysis } from "./analysis-controls";
import { Spectrum } from "./spectrum";
import { PrismOpening } from "./prism-opening";
import { ShareActions } from "./share-actions";
import { ViewFilters } from "./view-filters";
import { CampRoom } from "./camp-room";
import { displayQuestion, originalQuestionUrl, questionKindOf, questionPresentation, type QuestionKind } from "@/lib/question";
import { prepareMap } from "@/lib/grouping";
import { distinctArguments, repeatsText } from "@/lib/reading";

type SnapshotMeta = {id:string;sources:number;readable:number;grouped:number;unassigned:number;camps:number;generatedAt:string};
type ReadEntry = {campId:string;campLabel:string;question:string};
const READ_KEY="prism-reads-v1", INTEREST_KEY="prism-interests-v1";
function localRead<T>(key:string,fallback:T):T { try { const v=localStorage.getItem(key); return v ? JSON.parse(v) as T : fallback; } catch { return fallback; } }
function localWrite(key:string,value:unknown) { try { localStorage.setItem(key,JSON.stringify(value)); } catch { /* storage optional */ } }
function dateText(value:string|number) { return new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(typeof value==="number" ? value*1000 : value)); }
function reducedMotion() { return matchMedia("(prefers-reduced-motion: reduce)").matches; }
function focusElement(id:string) { requestAnimationFrame(() => requestAnimationFrame(() => { const el=document.getElementById(id); el?.focus({preventScroll:true}); el?.scrollIntoView({behavior:reducedMotion()?"instant":"smooth",block:"start"}); })); }
function PrismMark() { return <svg width="36" height="36" viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M20 5 36 33H4L20 5Z" stroke="currentColor" strokeWidth="1.5"/><path d="M0 21h15l10-4m0 0 15-8m-15 8 15 4m-15-4 15 15" stroke="currentColor" strokeWidth="1.5"/><path d="m25 17 15 4" stroke="#ba562e"/><path d="m25 17 15-8" stroke="#3568db"/></svg>; }
function Header({id,state,onView,kind="unknown"}:{id?:string;state?:ViewState;onView?:(view:ViewState["view"])=>void;kind?:QuestionKind}) {
  const labels=questionPresentation(kind);
  return <header className="site-header"><a className="brand" href="/" aria-label="棱镜 Prism 首页"><PrismMark/><span>棱镜 <b>Prism</b></span></a>{id && state && onView ? <nav aria-label="当前问题视图">{([["explore",labels.readingTitle],["map",labels.chartTitle]] as const).map(([v,label]) => <a key={v} href={`/map/${id}?${viewQuery({...state,view:v})}`} aria-current={state.view===v?"page":undefined} onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey){e.preventDefault();onView(v);}}}>{label}</a>)}</nav> : <nav aria-label="主导航"><a href="/#questions">发现问题<ArrowUpRight size={14}/></a></nav>}</header>;
}
function Footer() { return <footer className="site-footer"><a href="/" className="footer-brand"><PrismMark/>棱镜 Prism</a><p>先看清分歧，再做判断。</p><span>知乎黑客松 S3 / AI × 知识与探索</span><a className="footer-code" href="https://github.com/ling634/prism-zhihu" target="_blank" rel="noopener noreferrer">项目代码<ArrowUpRight size={14}/></a></footer>; }
function OfflineSupport() {
  const [offline,setOffline]=useState(false);
  useEffect(()=>{const update=()=>setOffline(!navigator.onLine);update();window.addEventListener("online",update);window.addEventListener("offline",update);if("serviceWorker" in navigator&&process.env.NODE_ENV==="production")navigator.serviceWorker.register("/sw.js").catch(()=>{});return()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update);};},[]);
  return offline?<div className="offline-banner" role="status"><WifiOff size={16}/>目前离线。已缓存的演示仍可阅读，原文链接需要联网。</div>:null;
}
function InterestPicker({selected,onChange,close}:{selected:string[];onChange:(tags:string[])=>void;close:()=>void}) {
  const [draft,setDraft]=useState(selected); const panel=useRef<HTMLElement>(null);
  useEffect(()=>{const previous=document.activeElement as HTMLElement;panel.current?.focus();function keys(e:KeyboardEvent){if(e.key==="Escape")close();if(e.key==="Tab"){const items=panel.current?.querySelectorAll<HTMLElement>("button");if(!items?.length)return;const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}}document.addEventListener("keydown",keys);return()=>{document.removeEventListener("keydown",keys);previous?.focus();};},[close]);
  return <div className="modal-backdrop" onClick={close}><section ref={panel} tabIndex={-1} className="interest-modal" role="dialog" aria-modal="true" aria-labelledby="interest-title" onClick={e=>e.stopPropagation()}><button className="icon-button modal-close" aria-label="关闭兴趣选择" onClick={close}><X size={20}/></button><h2 id="interest-title">你对什么保持好奇？</h2><p>最多选 3 个，首页会优先展示相关问题。</p><div className="interest-options">{INTERESTS.map(tag=><button key={tag} className={`interest-tag ${draft.includes(tag)?"selected":""}`} aria-pressed={draft.includes(tag)} onClick={()=>setDraft(old=>old.includes(tag)?old.filter(t=>t!==tag):old.length<3?[...old,tag]:old)}>{tag}{draft.includes(tag)&&<Check size={15}/>}</button>)}</div><div className="modal-actions"><button className="text-button" onClick={close}>暂不设置</button><button className="button primary" onClick={()=>{onChange(draft);close();}}>保存兴趣 {draft.length}/3</button></div></section></div>;
}
export function PrismHome({snapshots,initialHot}:{snapshots:SnapshotMeta[];initialHot:HotResponse}) {
  const [opening,setOpening]=useState(true);
  const [hot,setHot]=useState(initialHot),[interests,setInterests]=useState<string[]>([]),[picker,setPicker]=useState(false),[reads,setReads]=useState<Record<string,ReadEntry>>({});
  useEffect(()=>{setInterests(localRead(INTEREST_KEY,[]));setReads(localRead(READ_KEY,{}));const c=new AbortController();fetch("/api/hot",{signal:c.signal}).then(r=>r.json()).then(d=>{if(Array.isArray(d.items))setHot(d);}).catch(()=>{});return()=>c.abort();},[]);
  const demos=[...DEMOS].sort((a,b)=>Number(interests.includes(b.topic))-Number(interests.includes(a.topic)));
  const lastRead=Object.entries(reads).filter(([id])=>DEMOS.some(d=>d.id===id)).at(-1);
  return <><PrismOpening onActiveChange={setOpening}/><OfflineSupport/><div className="page-shell" inert={opening}><Header/><main id="main-content">
    <section className="hero"><div className="hero-copy"><p className="instrument-label">一个问题的不同切面</p><h1>把观点分开，<br/>让理由<span>显影。</span></h1><p className="hero-description">先看清分歧，再做判断。</p><SearchBox/></div></section>
    <section id="questions" className="demo-section"><div className="section-heading"><div><span className="section-number">01</span><h2>从你关心的事开始</h2></div><button className="text-button" onClick={()=>setPicker(true)}><SlidersHorizontal size={17}/>{interests.length?`我的兴趣 · ${interests.length}`:"选择兴趣"}</button></div><div className="demo-grid">{demos.map((d,i)=>{const m=snapshots.find(s=>s.id===d.id);return <a key={d.id} href={`/map/${d.id}`} className={`demo-card color-${i}`}><div className="demo-card-top"><span>{d.topic}</span><ArrowUpRight size={21}/></div><h3>{d.question}</h3><p>{d.description}</p>{m&&<div className="demo-stat"><strong>{m.camps}<small>个可读阵营</small></strong><strong>{m.readable}<small>条默认可读</small></strong></div>}<div className="demo-card-bottom">演示问题<ArrowUpRight size={13}/></div></a>;})}</div></section>
    {lastRead&&<section className="returning-reader"><BookOpen size={26}/><div><h2>还有一种看法，你可能没读过</h2><p>上次读到「{lastRead[1].campLabel}」，这次看看同题其他阵营。</p></div><a className="button secondary" href={`/map/${lastRead[0]}?opposite=1`}>换个立场读<ArrowUpRight size={17}/></a></section>}
    <section className="hot-section"><div className="section-heading"><div><span className="section-number">02</span><h2>此刻，大家在讨论</h2></div><span className="subtle">{hot.fetchedAt?dateText(hot.fetchedAt):""} · {hot.mode==="snapshot"?"热榜快照":"知乎热榜"}</span></div><div className="hot-list">{hot.items.slice(0,4).map((item,i)=><QuestionAction key={item.url} question={item.url} label={item.title} index={i}/>)}{!hot.items.length&&<p>热榜暂不可用，可以先打开上面的演示。</p>}</div></section>
  </main><Footer/></div>{picker&&<InterestPicker selected={interests} close={()=>setPicker(false)} onChange={tags=>{setInterests(tags);localWrite(INTEREST_KEY,tags);}}/>}</>;
}

export function MapView({ id, initial }: { id: string; initial: MapResponse | null }) {
  const [result, setResult] = useState(()=>initial?{...initial,map:prepareMap(initial.map)}:null), [error, setError] = useState("");
  const [state, setState] = useState<ViewState>(DEFAULT_VIEW), [ready, setReady] = useState(false);
  const [showSearch, setShowSearch] = useState(false), [readCamp, setReadCamp] = useState("");
  const [notice, setNotice] = useState(""), [selectedConsensus, setSelectedConsensus] = useState<number | null>(null);
  const [roomDisplay, setRoomDisplay] = useState<string | null>(null), [roomClosing, setRoomClosing] = useState(false);
  const roomOrigin = useRef({ x: 195, y: 420 });
  const current = useRef(state), scrolls = useRef({ map: 0, explore: 0 }), restoringScroll = useRef(false);
  const map = result?.map;
  const kind = map ? questionKindOf(map) : "unknown", method = kind === "method", labels=questionPresentation(kind);
  function restoreScroll(view: ViewState["view"]) {
    const target = scrolls.current[view] || 0; restoringScroll.current = true;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      window.scrollTo({ top: target, behavior: "instant" });
      requestAnimationFrame(() => { restoringScroll.current = false; });
    }));
  }
  useEffect(() => {
    if (initial) return;
    const controller = new AbortController();
    try {
      const stored = sessionStorage.getItem(`prism-map:${id}`);
      if (stored) { const parsed = JSON.parse(stored); setResult({ ...parsed, map: prepareMap(mapSchema.parse(parsed.map)) }); }
    } catch { /* optional cache */ }
    fetch(`/api/maps/${encodeURIComponent(id)}`, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error("这份分析暂时无法读取，可以返回首页重新探索。");
      return response.json();
    }).then(data => setResult({ ...data, map: prepareMap(mapSchema.parse(data.map)) })).catch(cause => {
      if (cause.name !== "AbortError") setError(cause.message);
    });
    return () => controller.abort();
  }, [id, initial]);
  useEffect(() => {
    if (!map) return;
    const load = () => { const next = readView(location.search, map.camps.map(camp => camp.id)); current.current = next; setState(next); };
    load(); setReady(true);
    setReadCamp(localRead<Record<string, ReadEntry>>(READ_KEY, {})[id]?.campId || "");
    try { scrolls.current = JSON.parse(sessionStorage.getItem(`prism-scroll:${id}`) || '{"map":0,"explore":0}'); } catch { /* optional */ }
    const restore = () => { load(); restoreScroll(current.current.view); };
    const save = () => {
      if (restoringScroll.current || current.current.room) return;
      scrolls.current[current.current.view] = window.scrollY;
      try { sessionStorage.setItem(`prism-scroll:${id}`, JSON.stringify(scrolls.current)); } catch { /* optional */ }
    };
    window.addEventListener("popstate", restore); window.addEventListener("scroll", save, { passive: true });
    restoreScroll(current.current.view);
    return () => { window.removeEventListener("popstate", restore); window.removeEventListener("scroll", save); };
  }, [id, map]);
  useEffect(() => {
    if (state.room) { setRoomDisplay(state.room); setRoomClosing(false); return; }
    setRoomClosing(true);
    const timer = setTimeout(() => setRoomDisplay(null), reducedMotion() ? 0 : 360);
    return () => clearTimeout(timer);
  }, [state.room]);
  function change(patch: Partial<ViewState>, push?: boolean) {
    const before = current.current, next = { ...before, ...patch };
    const switching = before.view !== next.view;
    if (switching) scrolls.current[before.view] = window.scrollY;
    current.current = next; setState(next);
    const url = `${location.pathname}?${viewQuery(next)}`;
    if (push ?? (switching || before.room !== next.room)) history.pushState({ ...history.state, prismRoom: !!next.room }, "", url);
    else history.replaceState(history.state, "", url);
    if (switching) restoreScroll(next.view);
  }
  const sample = useMemo(() => map ? sampleView(map, state) : null, [map, state]);
  function markRead(camp: Camp) {
    if (!map) return;
    setReadCamp(camp.id);
    const entries = localRead<Record<string, ReadEntry>>(READ_KEY, {}); delete entries[id];
    entries[id] = { campId: camp.id, campLabel: camp.label, question: displayQuestion(map) }; localWrite(READ_KEY, entries);
  }
  function enterCamp(camp: Camp) {
    const element = document.querySelector('.fan-group.selected .spectrum-node,.distribution-item[aria-pressed="true"]')?.getBoundingClientRect();
    roomOrigin.current = element ? { x: element.x + element.width / 2, y: Math.max(0, Math.min(innerHeight, element.y + element.height / 2)) } : { x: innerWidth / 2, y: innerHeight / 2 };
    change({ room: camp.id, camp: camp.id }); markRead(camp);
  }
  function chooseCamp(camp: Camp) {
    if (current.current.camp === camp.id) { enterCamp(camp); return; }
    change({ camp: camp.id }); setNotice("");
  }
  function closeRoom() {
    if (!current.current.room) return;
    if (history.state?.prismRoom) history.back();
    else change({ room: "" }, false);
  }
  function otherSide() {
    const anchor = current.current.camp !== "all" ? current.current.camp : readCamp || sample?.active[0]?.id;
    const other = sample?.active.find(camp => camp.id !== anchor);
    if (!other) { setNotice("当前筛选下没有其他内容，可以放宽筛选。"); return; }
    enterCamp(other);
  }
  useEffect(() => {
    if (!ready || !sample) return;
    if (new URLSearchParams(location.search).get("opposite") === "1") {
      const previous = localRead<Record<string, ReadEntry>>(READ_KEY, {})[id]?.campId;
      const other = sample.active.find(camp => camp.id !== previous);
      if (other) enterCamp(other);
    }
  }, [ready, id]);
  if (!map || !sample || !result) return <><OfflineSupport/><div className="page-shell"><Header/><main className="empty-page"><CircleHelp size={32}/><h1>{error ? "分析暂时没有打开" : "正在读取分析"}</h1><p role={error ? "alert" : "status"}>{error || "稍等片刻。"}</p><a className="button primary" href="/">返回首页</a></main><Footer/></div></>;
  const title = displayQuestion(map), originalUrl = originalQuestionUrl(map);
  const shares = percentageShares(map.camps.map(camp => sample.counts.get(camp.id) ?? 0));
  const focused = sample.active.filter(camp => state.camp === "all" || camp.id === state.camp);
  const room = map.camps.find(camp => camp.id === roomDisplay);
  const excluded = map.sources.filter(source => source.quality !== "substantive" && source.quality !== "unreviewed");
  const reset = () => { change({ ...DEFAULT_VIEW, view: state.view }); setNotice("已恢复默认筛选。"); };
  const restoreAll = () => { change({ ...DEFAULT_VIEW, view: state.view, clean: false }); setNotice("已显示全部采样摘要。"); };
  const card = (camp: Camp) => <CampCard key={camp.id} camp={camp} index={map.camps.indexOf(camp)} kind={kind} sources={sample.sources.filter(source => camp.sourceIds.includes(source.id))} total={sample.stats.counted} share={shares[map.camps.indexOf(camp)]} voteShare={sample.stats.voteShares?.[map.camps.indexOf(camp)] ?? null} expanded={state.expanded === camp.id} onExpand={() => { change({ expanded: state.expanded === camp.id ? "" : camp.id }); markRead(camp); }} onRead={() => markRead(camp)}/>;
  return <><OfflineSupport/><div className="page-shell workspace" inert={!!roomDisplay}><Header id={id} state={state} kind={kind} onView={view => change({ view, room: "" })}/><main id="main-content" className="map-main">
    <div className="workspace-toolbar"><a className="text-button" href="/"><ArrowLeft size={16}/>发现其他问题</a><button className="text-button" aria-expanded={showSearch} onClick={() => setShowSearch(value => !value)}><Search size={16}/>{showSearch ? "收起搜索" : "换个问题"}</button></div>
    {showSearch && <SearchBox compact focus/>}
    <section className="map-intro"><div className="map-topline"><span className="topic-tag">{labels.typeLabel}</span><span className="mode-badge">{map.analysisStatus === "partial" ? "初步分组" : result.mode === "snapshot" ? "演示" : result.mode === "stale" ? "历史结果" : result.mode === "cache" ? "已有分析" : "新分析"}</span></div><h1>{title}</h1><p className="map-overview">{map.overview}</p>{labels.note&&<p className="question-type-note">{labels.note}</p>}<ShareActions title={title} questionUrl={originalUrl}/>{map.analysisStatus === "partial" && <ContinueAnalysis question={originalUrl || map.question} title={title} pending={map.pendingCount ?? 0} onResult={next=>{setResult({...next,map:prepareMap(next.map)});change({camp:"all",expanded:"",room:""});}}/>}{result.notice && <p className="notice">{result.notice}</p>}</section>
    {state.view === "map" ? <div className="map-workbench"><Spectrum map={map} sample={sample} focus={state.camp} onSelect={chooseCamp} onEnter={enterCamp} onDismiss={() => change({camp:"all"})} onConsensus={() => { setSelectedConsensus(0); focusElement("consensus-panel"); }}/></div> : <section className="camp-grid" aria-label={labels.readingTitle}>{focused.map(camp => card(camp))}{!focused.length && <EmptyFilter reset={reset}/>}</section>}
    <ViewFilters map={map} state={state} change={change} reset={reset}/>
    {notice && <p className="interaction-notice" role="status">{notice}</p>}
    {state.view === "map" && !sample.active.length && (sample.sources.length?<p className="empty-inline">尚未形成可比较的分组，可先阅读下方摘要。</p>:<EmptyFilter reset={reset}/>)}
    {sample.hidden.length > 0 && <details className="hidden-camps"><summary>筛选隐藏了 {sample.hidden.length} 个分组<ChevronDown size={15}/></summary><p>{sample.hidden.map(camp => camp.label).join("、")}。放宽筛选后可恢复。</p></details>}
    {(map.consensus.length > 0 || map.disagreements.length > 0) && <section className="common-ground" aria-label={method ? "共同准备与路径差异" : "共识与分歧"}>
      <div className="common-column" id="consensus-panel" tabIndex={-1}><div className="column-title"><span className="section-number">共同前提</span><h2>{method ? "出发前，都需要什么" : "他们也有交集"}</h2></div>{sample.consensus.map((item, index) => <div className={`ground-item ${selectedConsensus === index ? "highlight" : ""}`} key={index}><div className="camp-pills">{map.camps.filter(camp => item.sourceIds.some(ref => camp.sourceIds.includes(ref))).map(camp => <span key={camp.id} className={`color-${map.camps.indexOf(camp) % 4}`}>{camp.label}</span>)}</div><p>{item.text}</p><SourceRefs ids={item.sourceIds} map={map}/></div>)}{!sample.consensus.length && <p className="empty-inline">{method ? "暂未归纳出各路径共同的准备条件。" : "暂未找到有来源支持的共同前提。"}</p>}{sample.consensus.length < map.consensus.length && <button className="text-button" onClick={restoreAll}>恢复全样本查看共同前提</button>}</div>
      <div className="divide-column"><div className="column-title"><span className="section-number">{method ? "条件与取舍" : "争议切面"}</span><h2>{method ? "路径之间，怎么选择" : "究竟争在哪里"}</h2></div>{sample.disagreements.map((item, index) => <details className="disagreement-item" key={index}><summary>{item.axis}<ChevronDown size={17}/></summary><p>{item.text}</p><SourceRefs ids={item.sourceIds} map={map}/></details>)}{!sample.disagreements.length && <p className="empty-inline">{method ? "现有摘要还不足以比较路径差异。" : "现有摘要还不足以对照具体分歧。"}</p>}{sample.disagreements.length < map.disagreements.length && <button className="text-button" onClick={restoreAll}>恢复全样本查看{method ? "路径差异" : "分歧"}</button>}</div>
    </section>}
    {sample.unassigned.length > 0 && <section className="unassigned-section"><details><summary>还有 {sample.unassigned.length} 条未归类摘要<ChevronDown size={16}/></summary><div className="unassigned-grid">{sample.unassigned.map(source => <SourceCard key={source.id} source={source} onRead={() => {}}/>)}</div></details></section>}
    {map.hasOpposition && !method && <section className="opposite-section"><div><h2>再读一种看法</h2><p>{readCamp ? `读过「${map.camps.find(camp => camp.id === readCamp)?.label}」，再看看另一方的理由。` : "从一个与你直觉不同的阵营出发。"}</p></div><button className="button secondary" onClick={otherSide}>读另一个阵营<ArrowUpRight size={18}/></button></section>}
    {map.nextQuestions.length > 0 && <section className="next-questions"><div className="section-heading"><h2>接着问下去</h2></div>{map.nextQuestions.map(question => <QuestionAction key={question} question={question}/>)}</section>}
    <section className="methodology" id="methodology"><details><summary><CircleHelp size={18}/>数据说明<ChevronDown size={17}/></summary><div className="method-content"><p>采样于 {dateText(map.generatedAt)}。{map.samplingNote}</p><div className="sample-ledger" aria-label="采样统计"><div><strong>{map.sources.length}</strong><span>采集摘要</span></div><div><strong>{excluded.length}</strong><span>过滤标记</span></div><div><strong>{sample.sources.length}</strong><span>当前可读</span></div><div><strong>{sample.stats.counted}</strong><span>已归类</span></div><div><strong>{sample.stats.unknown}</strong><span>未归类</span></div></div><p>占比按当前筛选下已归类的摘要计算；预览或进入单个分组不改变分母。未归类摘要不计入占比，颜色不代表正确与否。</p><p>每条摘要只归入一个主要分组。{method ? "路径之间可能互补或先后衔接，面积不代表推荐程度或成功概率。" : kind==="debate" ? "按共同命题的立场排列，保留条件差异。" : "按回答的实际判断和比较口径分组，色带面积对应摘要占比，不表示支持或反对的方向。"}</p><p>检索：{map.queries.join("；")}。按回答链接去重，代表回答优先展示实质内容与明确论据。少数观点、低赞和个人经历不是过滤理由。</p><p>摘要经辅助归纳，有论据不表示完成了事实核查。{kind==="debate" && `样本争议度：${sample.stats.controversy === null ? "样本不足，暂不计算" : `${sample.stats.controversy}/100`}。`}{id === "running-knees" && "持续膝痛或已有损伤时，应咨询医生。"}</p><p>模型 {map.model} · {map.promptVersion}</p><details id="filter-log"><summary>查看过滤记录 · {excluded.length} 条<ChevronDown size={15}/></summary><div className="excluded-list">{excluded.map(source => <article key={source.id}><span className="evidence-tag">{QUALITY_LABELS[source.quality]}</span><p>{source.qualityReason}</p><blockquote>{source.summary.slice(0, 180)}</blockquote><a href={source.url} target="_blank" rel="noopener noreferrer">知乎原文<ExternalLink size={13}/></a></article>)}{!excluded.length && <p>本次没有过滤标记。</p>}</div></details></div></details></section>
  </main><Footer/></div>{room && <CampRoom key={room.id} label={room.label} index={map.camps.indexOf(room)} chartTitle={labels.chartTitle} groupNoun={labels.groupNoun} question={title} closing={roomClosing} origin={roomOrigin.current} close={closeRoom}>{card(room)}</CampRoom>}</>;
}
function EmptyFilter({reset}:{reset:()=>void}) {return <div className="empty-filter"><Layers3 size={27}/><h2>这个条件下没有摘要</h2><p>可以放宽筛选；缺失的数据不会被补造。</p><button className="button secondary" onClick={reset}>重置筛选</button></div>;}
function SourceRefs({ids,map}:{ids:string[];map:PrismMap}) {return <div className="source-refs">{ids.map((id,i)=>{const s=map.sources.find(s=>s.id===id);return s?<a key={id} href={s.url} target="_blank" rel="noopener noreferrer" aria-label={`查看来源 ${i+1}：${s.claim}`}>来源 {i+1}<ExternalLink size={12}/></a>:null;})}</div>;}
function CampCard({camp,index,sources,total,share,voteShare,expanded,onExpand,onRead,kind}:{camp:Camp;index:number;kind:QuestionKind;sources:AnalyzedSource[];total:number;share:number;voteShare:number|null;expanded:boolean;onExpand:()=>void;onRead:()=>void}) {
  const arguments_=distinctArguments(camp,sources),method=kind==="method",labels=questionPresentation(kind);
  const chosen=representatives(sources),shown=expanded?rankSources(sources):chosen;
  const count=sources.filter(s=>s.stance!=="unclear").length;
  return <article className={`camp-card color-${index%6}`} id={`camp-${camp.id}`} tabIndex={-1}>
    <div className="camp-head"><div className="camp-top"><span className="instrument-label">{labels.groupNoun} {String(index+1).padStart(2,"0")}</span><span className="camp-share">{share}% <small>{count}/{total} 条</small></span></div><h2>{camp.label}</h2>
      <div className="camp-summary"><span className="reading-label">{method?"路径概述":"阵营概述"}</span><p>{camp.claim}</p></div>
      {voteShare!==null&&<p className="subtle">完整赞同合计占比 {voteShare}%</p>}
    </div>
    {arguments_.length>0&&<section className="camp-arguments" aria-label={method?"做法与条件":"关键理由"}><h3>{method?"做法与条件":"关键理由"}<span>棱镜整理</span></h3><ol>{arguments_.map((e,i)=><li key={i}><p>{e.text}</p></li>)}</ol></section>}
    <section className="camp-sources" aria-label={expanded?"全部采样摘要":"代表回答"}><h3>{expanded?"全部采样摘要":"代表回答"}<span>逐条阅读</span></h3>{shown.map((s,i)=><SourceCard key={s.id} source={s} onRead={onRead} number={i+1} omitClaim={sources.length===1||[camp.claim,...arguments_.map(e=>e.text)].some(text=>repeatsText(s.claim,text))} omitCondition={!!s.condition&&repeatsText(s.condition,camp.claim)}/>)}{!shown.length&&<p className="empty-inline">当前摘要缺少足够实质内容，未挑选代表回答。可展开全部查看。</p>}</section>
    <button className="camp-expand" aria-expanded={expanded} onClick={onExpand}>{expanded?"收起摘要":`查看这个${labels.groupNoun}的 ${sources.length} 条摘要`}<ChevronDown size={16}/></button>
  </article>;
}
function SourceCard({source,onRead,omitClaim=false,omitCondition=false,number=1}:{source:AnalyzedSource;onRead:()=>void;omitClaim?:boolean;omitCondition?:boolean;number?:number}) {
  const [imageFailed,setImageFailed]=useState(false);
  return <article className="source-card">
    {omitClaim?<h4 className="source-answer-title">回答 {String(number).padStart(2,"0")}</h4>:<><span className="source-label">{source.claim?"棱镜提炼":"待整理的回答"}</span><h4>{source.claim||`关于「${source.questionTitle}」的公开回答`}</h4></>}
    {(source.author||source.editedAt||source.votes!==undefined)&&<div className="source-author">{source.avatarUrl&&!imageFailed&&<img src={source.avatarUrl} alt="" width="28" height="28" loading="lazy" referrerPolicy="no-referrer" onError={()=>setImageFailed(true)}/>} {source.author&&<span>{source.author}</span>}{source.editedAt&&<span>{dateText(source.editedAt)}</span>}{source.votes!==undefined&&<span>{source.votes} 赞同</span>}</div>}
    <div className="source-excerpt"><span className="source-label">知乎摘要摘句</span><blockquote>{source.quote||source.summary.slice(0,120)}</blockquote></div>
    {source.condition&&!omitCondition&&<p className="condition"><span>适用条件</span>{source.condition}</p>}
    <div className="source-bottom"><span className="evidence-tag">{EVIDENCE_LABELS[source.evidenceType]}</span><a href={source.url} target="_blank" rel="noopener noreferrer" onClick={onRead}>知乎原文<ExternalLink size={13}/></a></div>
    {source.quality!=="substantive"&&<p className="quality-reason">{QUALITY_LABELS[source.quality]}：{source.qualityReason}</p>}
    <details className="source-details"><summary>展开完整摘要<ChevronDown size={13}/></summary><div className="source-full-summary"><span className="source-label">知乎提供的摘要</span><p>{source.summary}</p><small>所属问题：{source.questionTitle}</small></div></details>
  </article>;
}

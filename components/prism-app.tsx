"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Search, Sparkles, SlidersHorizontal, ExternalLink, BookOpen, Check, X, LoaderCircle, RotateCcw, ChevronDown, Quote, Layers3, Scale, CircleHelp, WifiOff, Bookmark, Compass, RefreshCw } from "lucide-react";
import { DEMOS, INTERESTS } from "@/lib/demo";
import { EVIDENCE_LABELS, QUALITY_LABELS, type AnalyzedSource, type Camp, type HotResponse, type MapResponse, type PrismMap } from "@/lib/types";
import { metrics } from "@/lib/metrics";

type SnapshotMeta = { id: string; sources: number; camps: number; generatedAt: string };
type ReadEntry = { campId: string; campLabel: string; question: string };
const READ_KEY = "prism-reads-v1";
const INTEREST_KEY = "prism-interests-v1";
function localRead<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback; } catch { return fallback; }
}
function localWrite(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* browsing works without local storage */ } }
function dateText(value: string | number) {
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(typeof value === "number" ? value * 1000 : value));
}

function PrismMark({ className = "" }: { className?: string }) {
  return <svg className={className} width="38" height="38" viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M20 4 36 32H4L20 4Z" stroke="currentColor" strokeWidth="1.7"/><path d="m20 4-5 28m5-28 7 28M4 32l17-12 15 12" stroke="currentColor" strokeWidth="1.1"/><path d="m1 17 12 3" stroke="#B2553C" strokeWidth="2"/><path d="m27 20 12-3m-10 7 10 2" stroke="#24685B" strokeWidth="2"/></svg>;
}
function Header({ map = false }: { map?: boolean }) {
  return <header className="site-header"><a className="brand" href="/" aria-label="棱镜 Prism 首页"><PrismMark/><span>棱镜 <b>Prism</b></span></a><nav aria-label="主导航"><a href="/" className={!map ? "active" : ""}>探索问题</a><a href="/map/gap-year" className={map ? "active" : ""}>观点地图</a><span className="nav-note">保持好奇，保留分歧</span></nav></header>;
}
function Footer() {
  return <footer className="site-footer"><a className="footer-brand" href="/"><PrismMark/>棱镜 Prism</a><p>观点来自知乎官方接口提供的公开摘要，分析由 AI 辅助完成。<br/>回到原文，保留自己的判断。</p><span>AI × 知识与探索<br/>知乎黑客松 S3 作品</span></footer>;
}
function OfflineSupport() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const change = () => setOffline(!navigator.onLine);
    change(); window.addEventListener("online", change); window.addEventListener("offline", change);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => { window.removeEventListener("online", change); window.removeEventListener("offline", change); };
  }, []);
  return offline ? <div className="offline-banner" role="status"><WifiOff size={16}/>目前离线。已缓存的演示仍可阅读，知乎原文需要联网打开。</div> : null;
}

function useAnalyze() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [sourceLinks, setSourceLinks] = useState<{ url: string; title: string }[]>([]);
  async function analyze(question: string) {
    if (loading) return;
    setLoading(true); setError(""); setSourceLinks([]); setStage("正在连接知乎公开知识");
    try {
      const response = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) });
      let result: MapResponse | null = null;
      if (response.headers.get("Content-Type")?.includes("application/x-ndjson")) {
        const reader = response.body?.getReader();
        if (!reader) throw new Error("连接中断，请稍后重试。");
        const decoder = new TextDecoder(); let pending = "";
        const accept = (line: string) => {
          if (!line.trim()) return;
          const event = JSON.parse(line);
          if (event.type === "progress") setStage(event.message);
          if (event.type === "result") result = event;
          if (event.type === "error") { setSourceLinks(event.sources || []); throw new Error(event.error); }
        };
        while (true) { const { done, value } = await reader.read(); pending += decoder.decode(value, { stream: !done }); const lines = pending.split("\n"); pending = lines.pop() || ""; for (const line of lines) accept(line); if (done) break; }
        if (pending.trim()) accept(pending);
      } else {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "暂时无法完成分析。");
        result = data;
      }
      if (!result) throw new Error("分析没有完成，请稍后重试。");
      const completed = result as MapResponse;
      try { sessionStorage.setItem(`prism-map:${completed.map.id}`, JSON.stringify(completed)); } catch { /* optional local cache */ }
      router.push(`/map/${completed.map.id}`);
    } catch (e) { setError(e instanceof Error ? e.message : "连接暂时中断，请稍后重试。"); }
    finally { setLoading(false); }
  }
  return { analyze, loading, stage, error, sourceLinks };
}
function SearchBox({ compact = false }: { compact?: boolean }) {
  const [value, setValue] = useState("");
  const { analyze, loading, stage, error, sourceLinks } = useAnalyze();
  function submit(event: FormEvent) { event.preventDefault(); void analyze(value); }
  return <div className={`search-block ${compact ? "compact" : ""}`}><form className="search-form" onSubmit={submit}>
    <Search size={22} aria-hidden="true"/><input aria-label="你想看清什么问题" placeholder="输入一个问题，或粘贴知乎问题链接" value={value} onChange={e => setValue(e.target.value)} minLength={3} maxLength={240} required disabled={loading}/>
    <button className="button primary" type="submit" disabled={loading}>{loading ? <LoaderCircle size={18} className="spin"/> : <Layers3 size={18}/>}<span>{loading ? "正在探索" : "看清分歧"}</span></button>
  </form>{loading ? <div className="loading-status" role="status"><LoaderCircle size={15} className="spin"/>{stage}<span>仅使用官方回答摘要</span></div> : !compact && <div className="search-hint"><span><Check size={14}/>无需登录</span><span><Check size={14}/>来源可追溯</span><span><Check size={14}/>保留不同立场</span></div>}
  {error && <div className="error-panel" role="alert"><CircleHelp size={19}/><div><p>{error}</p><a href="/map/gap-year">先试试已缓存的 Gap year 演示</a>{sourceLinks.length > 0 && <details><summary>已取得 {sourceLinks.length} 条公开来源</summary>{sourceLinks.slice(0, 10).map(s => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">{s.title}<ExternalLink size={12}/></a>)}</details>}</div></div>}</div>;
}

function InterestPicker({ selected, onChange, close }: { selected: string[]; onChange: (tags: string[]) => void; close: () => void }) {
  const [draft, setDraft] = useState(selected);
  function toggle(tag: string) { setDraft(old => old.includes(tag) ? old.filter(t => t !== tag) : old.length < 3 ? [...old, tag] : old); }
  return <div className="modal-backdrop" onClick={close}><section className="interest-modal" role="dialog" aria-modal="true" aria-labelledby="interest-title" onClick={e => e.stopPropagation()}><button className="icon-button modal-close" aria-label="关闭兴趣选择" onClick={close}><X size={20}/></button><span className="eyebrow">FOLLOW YOUR CURIOSITY</span><h2 id="interest-title">你对什么保持好奇？</h2><p>选 3 个兴趣方向，先遇见你关心的问题。<br/>仅保存在这台设备，随时可以修改。</p><div className="interest-options">{INTERESTS.map(tag => <button key={tag} className={`interest-tag ${draft.includes(tag) ? "selected" : ""}`} onClick={() => toggle(tag)} aria-pressed={draft.includes(tag)}>{tag}{draft.includes(tag) && <Check size={16}/>}</button>)}</div><div className="modal-actions"><button className="text-button" onClick={close}>先随便看看</button><button className="button primary" onClick={() => { onChange(draft); close(); }}>开始探索 {draft.length}/3</button></div></section></div>;
}

export function PrismHome({ snapshots, initialHot }: { snapshots: SnapshotMeta[]; initialHot: HotResponse }) {
  const [hot, setHot] = useState(initialHot);
  const [interests, setInterests] = useState<string[]>([]);
  const [picker, setPicker] = useState(false);
  const [reads, setReads] = useState<Record<string, ReadEntry>>({});
  useEffect(() => {
    setInterests(localRead(INTEREST_KEY, [])); setReads(localRead(READ_KEY, {}));
    // Offer onboarding without interrupting the first view of the product.
    if (!localRead("prism-onboarded", false)) { const timer = setTimeout(() => setPicker(true), 2500); return () => clearTimeout(timer); }
  }, []);
  useEffect(() => { const controller = new AbortController(); fetch("/api/hot", { signal: controller.signal }).then(r => r.json()).then(data => { if (data.items) setHot(data); }).catch(() => {}); return () => controller.abort(); }, []);
  const demos = [...DEMOS].sort((a, b) => Number(interests.includes(b.topic)) - Number(interests.includes(a.topic)));
  function closePicker() { setPicker(false); localWrite("prism-onboarded", true); }
  const lastRead = Object.entries(reads).filter(([id]) => DEMOS.some(d => d.id === id)).at(-1);
  return <><OfflineSupport/><div className="page-shell"><Header/><main>
    <section className="hero"><div className="hero-copy"><div className="eyebrow"><span className="small-rule"/> A DIFFERENT WAY TO UNDERSTAND</div><h1>一个问题，<br/>不止一种<span className="underlined">看法。</span></h1><p className="hero-description">先看清分歧，再做判断。<br/>把知乎里的不同立场展开，看见观点背后的理由。</p></div>
      <div className="hero-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><svg viewBox="0 0 420 330" className="prism-illustration"><defs><linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff" stopOpacity=".85"/><stop offset="1" stopColor="#c4cfc5" stopOpacity=".35"/></linearGradient></defs><path d="M8 194 145 157" stroke="#202823" strokeWidth="2"/><path d="m8 194 75-43" stroke="#202823" strokeWidth=".6" opacity=".3"/><path d="m212 52 118 206-223 12L212 52Z" fill="url(#glass)" stroke="#596c60" strokeWidth="1.5"/><path d="m212 52-32 157 150 49m-223 12 73-61m0 0 22 59" fill="none" stroke="#596c60" strokeWidth="1"/><path d="m253 160 159-62" stroke="#24685B" strokeWidth="3"/><path d="m268 184 144-4" stroke="#9B731C" strokeWidth="3"/><path d="m280 207 132 55" stroke="#B2553C" strokeWidth="3"/><path d="m145 157 35 52 73-49" fill="none" stroke="#202823" strokeOpacity=".5" strokeWidth="1.2"/><circle cx="253" cy="160" r="4" fill="#24685B"/><circle cx="268" cy="184" r="4" fill="#9B731C"/><circle cx="280" cy="207" r="4" fill="#B2553C"/></svg><span className="art-label label-in">同一个问题</span><span className="art-label label-out">看见不同的光</span><span className="art-caption">MORE PERSPECTIVES. CLEARER THINKING.</span></div>
    </section>
    <SearchBox/>
    <section className="demo-section" aria-labelledby="demo-heading"><div className="section-heading"><div><span className="eyebrow">START WITH A REAL QUESTION</span><h2 id="demo-heading">从一个真实的问题开始</h2></div><button className="text-button" onClick={() => setPicker(true)}><SlidersHorizontal size={16}/>{interests.length ? `我的兴趣 · ${interests.length}` : "选择兴趣"}</button></div>
      <div className="demo-grid">{demos.map(d => { const meta = snapshots.find(s => s.id === d.id); return <a href={`/map/${d.id}`} key={d.id} className={`demo-card demo-${d.id}`}><div className="demo-card-top"><span className="topic-tag">{d.topic}</span><Bookmark size={18}/></div><h3>{d.question}</h3><p>{d.description}</p><div className="demo-card-bottom"><span>{meta ? `${meta.camps} 个阵营 · ${meta.sources} 条摘要` : "演示准备中"}</span><span className="card-action">展开观点 <Layers3 size={16}/></span></div></a>; })}</div>
      <div className="snapshot-note"><BookOpen size={14}/><span>三个演示使用真实公开摘要快照，接口暂不可用时仍可探索。</span></div>
    </section>
    {lastRead && <section className="returning-reader"><div className="returning-icon"><RotateCcw size={22}/></div><div><span className="eyebrow">TRY ANOTHER PERSPECTIVE</span><h3>还记得「{lastRead[1].campLabel}」吗？</h3><p>你上次读过这个阵营。再回来，看看同一个问题的其他理由。</p></div><a className="button secondary" href={`/map/${lastRead[0]}?opposite=1`}>换个立场读</a></section>}
    <section className="hot-section" aria-labelledby="hot-heading"><div className="section-heading"><div><span className="eyebrow">QUESTIONS IN THE AIR</span><h2 id="hot-heading">大家正在关心什么</h2></div><span className="subtle">{hot.fetchedAt ? `${dateText(hot.fetchedAt)} · ${hot.mode === "snapshot" ? "热榜快照" : "知乎热榜"}` : "等待热榜更新"}</span></div><p className="section-note">热榜提供探索线索。是否存在真正分歧，需要打开后再看。</p>
      <div className="hot-list">{hot.items.slice(0, 4).map((item, i) => <HotQuestion key={item.url} item={item} index={i}/>)}{!hot.items.length && <p className="empty-inline">热榜暂时不可用，可以先探索上面的三个真实问题。</p>}</div>
    </section>
    <section className="manifesto"><PrismMark/><p>理解一个问题，<br/>也包括理解<span>为什么有人不同意。</span></p><div><span>保留分歧</span><span>看见论据</span><span>回到出处</span></div></section>
  </main><Footer/></div>{picker && <InterestPicker selected={interests} onChange={tags => { setInterests(tags); localWrite(INTEREST_KEY, tags); }} close={closePicker}/>}</>;
}
function HotQuestion({ item, index }: { item: HotResponse["items"][number]; index: number }) {
  const { analyze, loading, stage, error } = useAnalyze();
  return <div className="hot-row"><span className="hot-index">{String(index + 1).padStart(2, "0")}</span><div><h3>{item.title}</h3>{loading ? <p role="status">{stage}</p> : error ? <p className="inline-error" role="alert">{error}</p> : <p>{item.summary || "从这个问题出发，寻找不同立场。"}</p>}</div><button className="icon-button" aria-label={`探索：${item.title}`} disabled={loading} onClick={() => void analyze(item.url)}>{loading ? <LoaderCircle size={20} className="spin"/> : <Compass size={22}/>}</button></div>;
}

export function MapView({ id, initial }: { id: string; initial: MapResponse | null }) {
  const [result, setResult] = useState(initial);
  const [error, setError] = useState("");
  const [campFilter, setCampFilter] = useState("all");
  const [time, setTime] = useState("all");
  const [evidenceOnly, setEvidenceOnly] = useState(false);
  const [evidenceType, setEvidenceType] = useState("all");
  const [clean, setClean] = useState(true);
  const [readCamp, setReadCamp] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [expandedCamp, setExpandedCamp] = useState("");
  useEffect(() => {
    const reads = localRead<Record<string, ReadEntry>>(READ_KEY, {}); setReadCamp(reads[id]?.campId || "");
    if (!initial) {
      try { const stored = sessionStorage.getItem(`prism-map:${id}`); if (stored) setResult(JSON.parse(stored)); } catch { /* optional */ }
      const controller = new AbortController();
      fetch(`/api/maps/${encodeURIComponent(id)}`, { signal: controller.signal }).then(async r => { if (!r.ok) throw new Error("这份地图暂时无法读取，请回首页重新探索。"); return r.json(); }).then(setResult).catch(e => { if (e.name !== "AbortError") setError(e.message); });
      return () => controller.abort();
    }
  }, [id, initial]);
  useEffect(() => {
    if (!result) return;
    const query = new URLSearchParams(window.location.search);
    if (query.get("opposite") === "1") {
      const reads = localRead<Record<string, ReadEntry>>(READ_KEY, {});
      const other = result.map.camps.find(c => c.id !== reads[id]?.campId);
      if (other) { setExpandedCamp(other.id); document.getElementById(`camp-${other.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); }
    }
  }, [id, result]);
  const map = result?.map;
  const visible = useMemo(() => {
    if (!map) return [];
    const cutoff = new Date(map.generatedAt).getTime() / 1000 - 365 * 86400;
    const members = campFilter === "all" ? null : new Set(map.camps.find(c => c.id === campFilter)?.sourceIds ?? []);
    return map.sources.filter(s => (!members || members.has(s.id)) && (!clean || s.quality === "substantive") && (!evidenceOnly || s.evidenceType !== "none") && (evidenceType === "all" || s.evidenceType === evidenceType) && (time === "all" || time === "unknown" && !s.editedAt || time === "year" && !!s.editedAt && s.editedAt >= cutoff || time === "older" && !!s.editedAt && s.editedAt < cutoff));
  }, [map, campFilter, clean, time, evidenceOnly, evidenceType]);
  if (!map || !result) return <><OfflineSupport/><div className="page-shell"><Header map/><main className="empty-page">{error ? <><CircleHelp size={30}/><h1>地图暂时没有打开</h1><p>{error}</p><a className="button primary" href="/">回到首页</a></> : <><LoaderCircle size={30} className="spin"/><h1>正在展开观点地图</h1><p>保留分歧，回到出处。</p></>}</main><Footer/></div></>;
  const stats = metrics(visible, map.camps, map.hasOpposition);
  const visibleIds = new Set(visible.map(s => s.id));
  const shownCamps = map.camps.filter(c => campFilter === "all" || c.id === campFilter);
  const consensus = map.consensus.filter(s => s.sourceIds.every(ref => visibleIds.has(ref)));
  const disagreements = map.disagreements.filter(s => s.sourceIds.every(ref => visibleIds.has(ref)));
  const excluded = map.sources.filter(s => s.quality !== "substantive");
  const alternate = map.camps.find(c => c.id !== readCamp && c.sourceIds.some(ref => visibleIds.has(ref)));
  function markRead(camp: Camp) { setReadCamp(camp.id); const reads = localRead<Record<string, ReadEntry>>(READ_KEY, {}); reads[id] = { campId: camp.id, campLabel: camp.label, question: map!.question }; localWrite(READ_KEY, reads); }
  function reset() { setCampFilter("all"); setTime("all"); setEvidenceOnly(false); setEvidenceType("all"); setClean(true); }
  return <><OfflineSupport/><div className="page-shell"><Header map/><main className="map-main"><div className="map-breadcrumb"><a href="/">探索问题</a><span>/</span><span>观点地图</span><button className="text-button" onClick={() => setShowSearch(!showSearch)}><Search size={15}/>换个问题</button></div>{showSearch && <SearchBox compact/>}
    <section className="map-intro"><div className="map-topline"><span className="topic-tag">{map.topic}</span><span className={`mode-badge ${result.mode === "live" ? "live" : ""}`}>{result.mode === "snapshot" ? "真实演示快照" : result.mode === "stale" ? "历史缓存" : result.mode === "cache" ? "已缓存地图" : "实时分析"}</span></div><h1>{map.question}</h1><p className="map-overview">{map.overview}</p><div className="map-meta"><span><BookOpen size={14}/>{map.sources.length} 条公开回答摘要</span><span><Layers3 size={14}/>{map.camps.length} 个观点阵营</span><span>采样于 {dateText(map.generatedAt)} · 北京时间</span></div>{result.notice && <p className="notice" role="status">{result.notice}</p>}</section>
    <div className="source-boundary"><CircleHelp size={17}/><p>分析基于<span>官方接口摘要</span>，不是回答全文。这里的占比只描述本次采样，不能代表知乎全站意见。</p><a href="#methodology">了解方法</a></div>
    <section className="filters" aria-label="观点过滤器"><span className="filter-heading"><SlidersHorizontal size={17}/>筛选观点</span><label><span className="sr-only">按阵营筛选</span><select value={campFilter} onChange={e => setCampFilter(e.target.value)}><option value="all">全部阵营</option>{map.camps.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select><ChevronDown size={14}/></label><label><span className="sr-only">按时间筛选</span><select value={time} onChange={e => setTime(e.target.value)}><option value="all">全部时间</option><option value="year">采样前一年内</option><option value="older">更早的回答</option><option value="unknown">时间未知</option></select><ChevronDown size={14}/></label><label><span className="sr-only">按论据类型筛选</span><select value={evidenceType} onChange={e => setEvidenceType(e.target.value)}><option value="all">全部论据类型</option>{Object.entries(EVIDENCE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><ChevronDown size={14}/></label><label className="checkbox-label"><input type="checkbox" checked={evidenceOnly} onChange={e => setEvidenceOnly(e.target.checked)}/>只看有论据的</label><button className={`toggle-control ${clean ? "on" : ""}`} role="switch" aria-checked={clean} aria-label="去水过滤" onClick={() => setClean(!clean)}><span className="toggle-track"><span/></span>去水</button><button className="icon-button reset-button" aria-label="重置筛选" onClick={reset}><RotateCcw size={16}/></button></section>
    <div className="map-statline"><span>当前显示 <b>{visible.length}</b> 条摘要 · 可归类 {stats.counted} 条{stats.unknown > 0 && ` · 未归组 ${stats.unknown} 条`}</span><span className="controversy"><Scale size={15}/>样本争议度 <b>{stats.controversy === null ? "暂不计算" : `${stats.controversy}/100`}</b><a href="#methodology" aria-label="查看争议度计算方法"><CircleHelp size={14}/></a></span></div>
    <section className={`camp-grid count-${shownCamps.length}`} aria-label="观点阵营">{shownCamps.map(camp => <CampCard key={camp.id} camp={camp} index={map.camps.indexOf(camp)} sources={visible.filter(s => camp.sourceIds.includes(s.id))} total={stats.counted} voteShare={stats.voteShares?.[map.camps.indexOf(camp)] ?? null} expanded={expandedCamp === camp.id} onExpand={() => { setExpandedCamp(expandedCamp === camp.id ? "" : camp.id); markRead(camp); }} onRead={() => markRead(camp)}/>)}{!shownCamps.length && <div className="empty-inline">这次采样尚未形成可可靠归类的阵营，可以从底部来源继续阅读。</div>}</section>
    {visible.length === 0 && <div className="empty-filter"><Layers3 size={24}/><h3>这个条件下没有摘要</h3><p>来源缺少的信息不会被补造。试试放宽时间或论据条件。</p><button className="button secondary" onClick={reset}>重置筛选</button></div>}
    {visible.some(s => !map.camps.some(c => c.sourceIds.includes(s.id))) && <section className="unassigned-section"><h2>尚未归组的摘要</h2><p className="section-note">这些摘要暂未可靠归入某个阵营，仍保留原文供你判断，不计入阵营占比分母。</p><div className="demo-grid">{visible.filter(s => !map.camps.some(c => c.sourceIds.includes(s.id))).map(s => <SourceCard key={s.id} source={s} onRead={() => {}}/>)}</div></section>}
    {!stats.voteShares && <p className="vote-note">赞同元数据不完整或总赞同为零，本页不计算赞同占比。回答数占比仍按当前可归类样本计算。</p>}
    <section className="common-ground" aria-label="共识与分歧"><div className="common-column"><div className="column-title"><Check size={20}/><span className="eyebrow">COMMON GROUND</span><h2>共识</h2></div>{consensus.length ? consensus.map((item, i) => <div className="ground-item" key={i}><p>{item.text}</p><SourceRefs ids={item.sourceIds} map={map}/></div>) : <p className="empty-inline">当前筛选下，摘要不足以确认跨阵营共识。</p>}</div><div className="divide-column"><div className="column-title"><Scale size={20}/><span className="eyebrow">THE REAL DIVIDE</span><h2>分歧</h2></div>{disagreements.length ? disagreements.map((item, i) => <div className="ground-item" key={i}><h3>{item.axis}</h3><p>{item.text}</p><SourceRefs ids={item.sourceIds} map={map}/></div>) : <p className="empty-inline">当前筛选下，没有足够的跨阵营摘要支撑分歧对照。</p>}</div></section>
    {map.hasOpposition && alternate && <section className="opposite-section"><div className="opposite-symbol"><RotateCcw size={28}/></div><div><span className="eyebrow">READ THE OTHER SIDE</span><h2>对立面必读</h2><p>{readCamp ? `你读过「${map.camps.find(c => c.id === readCamp)?.label}」，也看看「${alternate.label}」的理由。` : `先放下熟悉的判断，看看「${alternate.label}」的理由。`}</p><small>点开只表示阅读，不代表认同；记录只存在这台设备。</small></div><button className="button secondary" onClick={() => { setCampFilter("all"); setExpandedCamp(alternate.id); markRead(alternate); setTimeout(() => document.getElementById(`camp-${alternate.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 20); }}>读另一个阵营 <BookOpen size={17}/></button></section>}
    <section className="next-questions"><span className="eyebrow">A BETTER NEXT QUESTION</span><h2>下一个值得问的问题</h2><p className="section-note">由当前分歧生成的探索建议，不代表知乎已有同名问题。</p><div>{map.nextQuestions.map(q => <NextQuestion key={q} question={q}/>)}</div></section>
    <section className="methodology" id="methodology"><details><summary><CircleHelp size={18}/>这张地图是怎么来的？<ChevronDown size={18}/></summary><div className="method-content"><p>{map.samplingNote}</p><p>检索变体：{map.queries.join("；")}。来源先按回答链接去重，再抽取主张、适用条件和论据，最后归纳阵营。低赞或少数意见不会自动被过滤。</p><p>“有论据”只表示摘要中能识别个人经历、研究/数据引用、政策引用或推理，不表示完成了独立事实核验。原文可能包含摘要未展示的限定条件。</p><p>争议度 = 阵营回答数分布的归一化熵 × 100。至少 10 条可归类回答、至少两个实际对立阵营才计算；数值越高只说明样本分布越接近，不表示哪一方正确。</p><p>当前 {map.sources.length} 条采样中，{excluded.length} 条被标为论证较少、推广、离题或重复。关闭“去水”可查看原因。无法归类不计入阵营占比分母；时间未知不计入有日期的筛选。</p><p>模型 {map.model} · 分析版本 {map.promptVersion}。全部分析基于摘要，全文请回知乎阅读。{id === "running-knees" && "跑步问题涉及健康，社区立场对照不能替代个体情况评估。"}</p></div></details>
      {excluded.length > 0 && <details><summary><SlidersHorizontal size={18}/>查看过滤记录 · {excluded.length} 条<ChevronDown size={18}/></summary><div className="excluded-list">{excluded.map(s => <div key={s.id}><span className="evidence-tag">{QUALITY_LABELS[s.quality]}</span><p>{s.qualityReason}</p><blockquote>{s.summary.slice(0, 160)}</blockquote><a href={s.url} target="_blank" rel="noopener noreferrer">知乎原文 <ExternalLink size={13}/></a></div>)}</div></details>}
    </section>
  </main><Footer/></div></>;
}

function SourceRefs({ ids, map }: { ids: string[]; map: PrismMap }) {
  return <div className="source-refs">{ids.slice(0, 4).map((id, i) => { const s = map.sources.find(s => s.id === id); return s ? <a key={id} href={s.url} target="_blank" rel="noopener noreferrer" aria-label={`查看来源 ${i + 1} 的知乎原文`}>来源 {i + 1}<ExternalLink size={11}/></a> : null; })}</div>;
}
function CampCard({ camp, index, sources, total, voteShare, expanded, onExpand, onRead }: { camp: Camp; index: number; sources: AnalyzedSource[]; total: number; voteShare: number | null; expanded: boolean; onExpand: () => void; onRead: () => void }) {
  const known = sources.filter(s => s.stance !== "unclear").length;
  const share = total > 0 ? Math.round(100 * known / total) : 0;
  const sourceIds = new Set(sources.map(s => s.id));
  const arguments_ = camp.evidence.filter(e => e.sourceIds.every(id => sourceIds.has(id)));
  const reps = camp.representativeIds.flatMap(id => sources.filter(s => s.id === id));
  const extra = sources.filter(s => !reps.some(r => r.id === s.id) && s.quality === "substantive");
  const shown = expanded ? sources : [...reps, ...extra].slice(0, 2);
  return <article className={`camp-card camp-color-${index % 4}`} id={`camp-${camp.id}`}><div className="camp-stripe"/><div className="camp-head"><div className="camp-label"><span className="camp-dot"/>观点阵营</div><span className="camp-share">{share}<small>%</small></span><h2>{camp.label}</h2><p>{camp.claim}</p><div className="camp-count"><span>{known} 条采样回答</span>{voteShare !== null && <span>采样赞同占比 {voteShare}%</span>}</div><div className="share-track"><span style={{ width: `${share}%` }}/></div></div>
    <div className="camp-arguments"><h3><Scale size={15}/>关键论据</h3>{arguments_.length ? <ul>{arguments_.map((e, i) => <li key={i}>{e.text}</li>)}</ul> : <p className="empty-inline">当前筛选下，没有足够的摘要支撑完整论据。</p>}</div>
    <div className="camp-sources"><h3><Quote size={15}/>代表回答 <span>来自官方摘要</span></h3>{shown.map(s => <SourceCard key={s.id} source={s} onRead={onRead}/>)}{!shown.length && <p className="empty-inline">当前筛选下暂无代表回答。</p>}</div>
    <button className="camp-expand" onClick={onExpand} aria-expanded={expanded}>{expanded ? "收起摘要" : `查看这个阵营的 ${sources.length} 条摘要`}<ChevronDown size={16} className={expanded ? "rotated" : ""}/></button></article>;
}
function SourceCard({ source, onRead }: { source: AnalyzedSource; onRead: () => void }) {
  return <div className="source-card"><div className="source-author"><span className="author-avatar">{source.author?.slice(0, 1) || "知"}</span><div><b>{source.author || "公开回答 · 作者未提供"}</b><span>{source.editedAt ? dateText(source.editedAt) : "时间未知"}{source.votes !== undefined ? ` · ${source.votes} 赞同` : ""}</span></div></div><blockquote>{source.quote || source.summary.slice(0, 120)}</blockquote>{source.condition && <p className="condition"><span>适用条件</span>{source.condition}</p>}<div className="source-bottom"><span className="evidence-tag">{EVIDENCE_LABELS[source.evidenceType]}</span><a href={source.url} target="_blank" rel="noopener noreferrer" onClick={onRead}>知乎原文 <ExternalLink size={13}/></a></div>{source.quality !== "substantive" && <p className="quality-reason">{QUALITY_LABELS[source.quality]}：{source.qualityReason}</p>}<details className="source-details"><summary>查看接口摘要<ChevronDown size={12}/></summary><p>{source.summary}</p><small>所属问题：{source.questionTitle}</small></details></div>;
}
function NextQuestion({ question }: { question: string }) {
  const { analyze, loading, stage, error } = useAnalyze();
  return <div className="next-question"><button disabled={loading} onClick={() => void analyze(question)}><Search size={17}/><span>{question}</span>{loading ? <LoaderCircle size={16} className="spin"/> : <Compass size={18}/>}</button>{loading && <small role="status">{stage}</small>}{error && <small role="alert" className="inline-error">{error}</small>}</div>;
}

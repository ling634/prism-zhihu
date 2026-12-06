"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowUpRight, LoaderCircle, X } from "lucide-react";
import { mapSchema, type MapResponse } from "@/lib/types";

export function useAnalyze(onResult?: (result: MapResponse) => void) {
  const router = useRouter();
  const [loading, setLoading] = useState(false), [stage, setStage] = useState("");
  const [error, setError] = useState(""), [elapsed, setElapsed] = useState(0);
  const [sourceLinks, setSourceLinks] = useState<{url: string; title: string}[]>([]);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort("unmount"), []);
  async function analyze(raw: string, title?: string, resume = false) {
    if (controller.current) return;
    const question = raw.trim();
    if (question.length < 3 || question.length > 240) { setError("请输入 3–240 个字的问题，或完整的知乎问题链接。"); return; }
    const active = new AbortController(); controller.current = active;
    setLoading(true); setError(""); setSourceLinks([]); setElapsed(0); setStage("正在连接知乎公开知识");
    const start = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    const timeout = setTimeout(() => active.abort("timeout"), 115_000);
    try {
      const response = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({question, title, ...(resume?{resume:true}:{})}), signal: active.signal });
      let completed: MapResponse | null = null;
      const accept = (data: Record<string, unknown>) => {
        if (data.type === "progress" && typeof data.message === "string") setStage(data.message);
        if (data.type === "error" || data.error) {
          if (Array.isArray(data.sources)) setSourceLinks(data.sources.filter((s): s is {url:string;title:string} => !!s && typeof s.url === "string" && /^https:\/\/www\.zhihu\.com\//.test(s.url) && typeof s.title === "string"));
          throw new Error(typeof data.error === "string" ? data.error : "分析未完成，请稍后重试。");
        }
        if (data.map) {
          const parsed = mapSchema.safeParse(data.map);
          if (!parsed.success) throw new Error("这份分析暂时无法读取，请重试。");
          completed = { map: parsed.data, mode: data.mode === "snapshot" || data.mode === "cache" || data.mode === "stale" ? data.mode : "live", notice: typeof data.notice === "string" ? data.notice : undefined };
        }
      };
      if (response.headers.get("Content-Type")?.includes("application/x-ndjson")) {
        const reader = response.body?.getReader(); if (!reader) throw new Error("连接中断，请重试。");
        const decoder = new TextDecoder(); let pending = "";
        while (true) { const {done, value} = await reader.read(); pending += decoder.decode(value, {stream:!done}); const lines = pending.split("\n"); pending = lines.pop() || ""; for (const line of lines) if (line.trim()) accept(JSON.parse(line)); if (done) break; }
        if (pending.trim()) accept(JSON.parse(pending));
      } else { const data = await response.json(); if (!response.ok && !data.error) throw new Error("服务暂时不可用，请重试或阅读演示。"); accept(data); }
      if (!completed) throw new Error("连接结束，但分析未完成。可重试或先阅读演示。");
      const result = completed as MapResponse;
      try { sessionStorage.setItem(`prism-map:${result.map.id}`, JSON.stringify(result)); } catch { /* optional */ }
      if(onResult)onResult(result);
      else router.push(`/map/${result.map.id}?view=map`);
    } catch (e) {
      if (active.signal.aborted) setError(active.signal.reason === "timeout" ? "等待超时，你的问题已保留。可以重试或先看演示。" : "已取消，你的问题已保留。");
      else setError(e instanceof Error ? e.message : "连接中断，请重试。");
    } finally { clearInterval(timer); clearTimeout(timeout); controller.current = null; setLoading(false); }
  }
  return { analyze, loading, stage, elapsed, error, sourceLinks, cancel: () => controller.current?.abort("cancel") };
}
type Analysis = ReturnType<typeof useAnalyze>;
export function ContinueAnalysis({question,title,pending,onResult}:{question:string;title:string;pending:number;onResult:(result:MapResponse)=>void}) {
  const task=useAnalyze(onResult);
  const resume=()=>void task.analyze(question,title,true);
  return <div className="partial-analysis"><span>{pending?`还有 ${pending} 条摘要待整理` : "已可阅读，分组还可继续完善"}</span><button className="text-button" disabled={task.loading} onClick={resume}>{task.loading?"正在继续整理":pending?"继续整理":"完善分组"}<ArrowUpRight size={14}/></button><AnalysisFeedback task={task} retry={resume}/></div>;
}
export function AnalysisFeedback({ task, retry }: { task: Analysis; retry: () => void }) {
  return <>{task.loading && <div className="loading-status"><span role="status"><LoaderCircle size={16} className="spin"/>{task.stage} · {task.elapsed} 秒</span><button className="text-button" onClick={task.cancel}>取消<X size={15}/></button></div>}
    {task.error && <div className="error-panel" role="alert"><p>{task.error}</p><div className="error-actions"><button className="text-button" onClick={retry}>重试</button><a href="/#questions">先看演示问题</a></div>{task.sourceLinks.length > 0 && <details><summary>已找到 {task.sourceLinks.length} 条回答</summary>{task.sourceLinks.map(s => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">{s.title}<ArrowUpRight size={13}/></a>)}</details>}</div>}</>;
}
export function SearchBox({ compact = false, focus = false }: { compact?: boolean; focus?: boolean }) {
  const [value, setValue] = useState(""); const input = useRef<HTMLInputElement>(null); const task = useAnalyze();
  useEffect(() => { if (focus) input.current?.focus(); }, [focus]);
  function submit() { if (value.trim().length < 3 || value.trim().length > 240) input.current?.focus(); void task.analyze(value); }
  return <div className={`search-block ${compact ? "compact" : ""}`}><form className="search-form" noValidate onSubmit={e => { e.preventDefault(); submit(); }}>
    <Search size={21}/><label className="sr-only" htmlFor={compact ? "change-question" : "home-question"}>你想看清什么问题</label><input id={compact ? "change-question" : "home-question"} ref={input} aria-invalid={!!task.error} placeholder="输入问题，或粘贴知乎问题链接" value={value} onChange={e => setValue(e.target.value)} maxLength={240} disabled={task.loading}/><button className="button primary" disabled={task.loading} type="submit">{task.loading ? "正在分析" : "展开观点"}<ArrowUpRight size={18}/></button>
  </form><AnalysisFeedback task={task} retry={submit}/></div>;
}
export function QuestionAction({ question, label, index }: {question:string;label?:string;index?:number}) {
  const task = useAnalyze();
  return <div className="question-action"><button className="question-action-button" disabled={task.loading} onClick={() => void task.analyze(question, label)}>{index !== undefined && <span className="row-index">{String(index + 1).padStart(2,"0")}</span>}<span>{label || question}</span>{task.loading ? <LoaderCircle className="spin" size={18}/> : <ArrowUpRight size={20}/>}</button><AnalysisFeedback task={task} retry={() => void task.analyze(question, label)}/></div>;
}

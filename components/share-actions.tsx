"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Share2, X } from "lucide-react";

export function ShareActions({ title, questionUrl }: { title: string; questionUrl?: string }) {
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState<{ label: string; url: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 3500);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    if (!manual) return;
    const previous = document.activeElement as HTMLElement;
    input.current?.focus(); input.current?.select();
    return () => previous?.focus({ preventScroll: true });
  }, [manual]);
  async function copy(url: string, label: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(url); setMessage(`${label}已复制`);
    } catch { setManual({ label, url }); }
  }
  async function share() {
    const url = location.href;
    if (navigator.share) {
      try { await navigator.share({ title: `${title} · 棱镜 Prism`, text: "看看这个问题的不同切面", url }); return; }
      catch (error) { if (error instanceof Error && error.name === "AbortError") return; }
    }
    await copy(url, "棱镜分析链接");
  }
  return <div className="share-actions">
    {questionUrl && <><a className="text-button original-question" href={questionUrl} target="_blank" rel="noopener noreferrer">知乎原问题<ExternalLink size={13}/></a><button className="text-button" onClick={() => void copy(questionUrl, "原问题链接")}><Copy size={14}/>复制原问题链接</button></>}
    <button className="text-button" onClick={() => void share()}><Share2 size={15}/>分享棱镜分析</button>
    <span className="copy-status" role="status">{message && <><Check size={13}/>{message}</>}</span>
    {manual && <div className="copy-fallback" role="group" aria-label={manual.label} onKeyDown={event => { if (event.key === "Escape") setManual(null); }}><label htmlFor="manual-share-link">{manual.label} · 长按或选中复制</label><div><input id="manual-share-link" ref={input} readOnly value={manual.url} onClick={event => event.currentTarget.select()}/><button className="icon-button" aria-label="收起复制链接" onClick={() => setManual(null)}><X size={17}/></button></div></div>}
  </div>;
}

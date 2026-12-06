"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, X } from "lucide-react";

const INTRO_KEY = "prism-opening-v2";

export function PrismOpening({ onActiveChange }: { onActiveChange: (active: boolean) => void }) {
  // Server-render the cover so hydration cannot reveal the home screen first.
  const [visible, setVisible] = useState(true);
  const [replay, setReplay] = useState(0);
  const skip = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    onActiveChange(visible);
    if (!visible) return;
    let seen = false;
    try { seen = localStorage.getItem(INTRO_KEY) === "true"; } catch { /* optional storage */ }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || seen && replay === 0) {
      setVisible(false); return;
    }
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    skip.current?.focus({ preventScroll: true });
    const finish = () => {
      try { localStorage.setItem(INTRO_KEY, "true"); } catch { /* optional storage */ }
      setVisible(false);
    };
    const firstPaint = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? performance.now();
    const timer = setTimeout(finish, replay ? 3000 : Math.max(0, 3000 - (performance.now() - firstPaint)));
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
      if (event.key === "Tab") { event.preventDefault(); skip.current?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer); document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
      if (previous && previous !== document.body) previous.focus({ preventScroll: true });
    };
  }, [replay, visible, onActiveChange]);

  return <>
    {visible && <div key={replay} className="prism-opening" role="dialog" aria-modal="true" aria-label="棱镜开场">
      <div className="opening-grain"/>
      <svg className="opening-optics" viewBox="0 0 800 800" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="opening-glass" x1="290" y1="290" x2="530" y2="490" gradientUnits="userSpaceOnUse"><stop stopColor="#ffffff" stopOpacity=".25"/><stop offset=".45" stopColor="#9baccc" stopOpacity=".04"/><stop offset="1" stopColor="#dbeeff" stopOpacity=".32"/></linearGradient>
          <linearGradient id="opening-incident" x1="400" y1="0" x2="400" y2="470" gradientUnits="userSpaceOnUse"><stop stopColor="white" stopOpacity="0"/><stop offset=".4" stopColor="#cddffd" stopOpacity=".5"/><stop offset="1" stopColor="white"/></linearGradient>
          <filter id="opening-glow"><feGaussianBlur stdDeviation="7"/></filter>
          <filter id="opening-soft"><feGaussianBlur stdDeviation="22"/></filter>
          {["#68a8ff", "#5ad9c2", "#f1cd76", "#ff997a"].map((color, i) => <linearGradient key={color} id={`opening-ray-${i}`} x1="400" y1="470" x2={130 + i * 180} y2="850" gradientUnits="userSpaceOnUse"><stop stopColor={color} stopOpacity=".9"/><stop offset="1" stopColor={color} stopOpacity="0"/></linearGradient>)}
        </defs>
        <ellipse className="opening-aura" cx="400" cy="435" rx="120" ry="95" fill="#bddcff" opacity=".12" filter="url(#opening-soft)"/>
        <g className="opening-beam"><path d="M400 -100V332L400 472" stroke="url(#opening-incident)" strokeWidth="16" opacity=".35" filter="url(#opening-glow)"/><path d="M400 -100V332L400 472" stroke="url(#opening-incident)" strokeWidth="2"/></g>
        <g className="opening-glass"><path d="M400 300 554 481 246 481Z" fill="url(#opening-glass)" stroke="#dce9ff" strokeOpacity=".7" strokeWidth="1.2"/><path d="M400 300 461 458 554 481M461 458 246 481M400 300V481" stroke="#e4efff" strokeOpacity=".18"/><path d="M400 300 246 481" stroke="white" strokeOpacity=".8"/><path d="M246 481 554 481" stroke="white" strokeOpacity=".5"/></g>
        <g className="opening-rays"><path d="M398 478 40 850 270 850Z" fill="url(#opening-ray-0)"/><path d="M399 478 270 850 410 850Z" fill="url(#opening-ray-1)"/><path d="M401 478 410 850 540 850Z" fill="url(#opening-ray-2)"/><path d="M402 478 540 850 780 850Z" fill="url(#opening-ray-3)"/><path d="M399 478 130 850M400 478 350 850M401 478 480 850M402 478 660 850" stroke="#e0eaff" strokeOpacity=".5" strokeWidth="1"/></g>
        <circle className="opening-flare" cx="400" cy="478" r="11" fill="white" filter="url(#opening-glow)"/>
      </svg>
      <div className="opening-wordmark"><span>棱镜 <b>Prism</b></span><p>先看清分歧，再做判断。</p></div>
      <button ref={skip} className="opening-skip" onClick={() => { try { localStorage.setItem(INTRO_KEY, "true"); } catch { /* optional storage */ } setVisible(false); }} aria-label="跳过动画">跳过<X size={15}/></button>
      <span className="opening-coordinate" aria-hidden="true">ONE QUESTION / MANY PERSPECTIVES</span>
    </div>}
    <button className="text-button replay-opening" hidden={visible} onClick={() => { setReplay(value => value + 1); setVisible(true); }}><RotateCcw size={13}/>重播开场</button>
  </>;
}

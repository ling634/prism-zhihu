"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { ShareActions } from "./share-actions";

export function CampRoom({ label, index, chartTitle, groupNoun, question, closing, origin, close, children }: {
  label: string; index: number; chartTitle: string; groupNoun: string; question: string; closing: boolean; origin: { x: number; y: number }; close: () => void; children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const onClose = useRef(close);
  onClose.current = close;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow, padding = document.body.style.paddingRight;
    const gutter = innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (gutter > 0) document.body.style.paddingRight = `${gutter}px`;
    back.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose.current(); }
      if (event.key !== "Tab") return;
      const items = [...(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input,select,[tabindex="0"]') ?? [])].filter(item => item.getClientRects().length > 0);
      const first = items[0], last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow; document.body.style.paddingRight = padding;
      document.removeEventListener("keydown", onKey);
      previous?.focus({ preventScroll: true });
    };
  }, []);
  const style = { "--room-x": `${origin.x}px`, "--room-y": `${origin.y}px` } as CSSProperties;
  return <section ref={panel} className={`camp-room color-${index % 6} ${closing ? "is-closing" : ""}`} style={style} role="dialog" aria-modal="true" aria-labelledby="room-title">
    <div className="room-color-wash" aria-hidden="true"/>
    <div className="camp-room-scroll">
      <header className="room-header"><button ref={back} className="room-back" onClick={close}><ArrowLeft size={17}/>返回{chartTitle}</button><span>{groupNoun} {String(index + 1).padStart(2, "0")}<i/></span></header>
      <div className="room-content"><h1 id="room-title" className="room-question">{question}</h1><ShareActions title={`${question} · ${label}`}/>{children}</div>
    </div>
  </section>;
}

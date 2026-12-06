import type { AnalyzedSource, Camp } from "./types";

export function normalizedText(text: string) {
  return text.toLowerCase().replace(/例如|比如/g, "").replace(/[^\p{Script=Han}a-z0-9]/gu, "");
}
export function repeatsText(left: string, right: string) {
  const a = normalizedText(left), b = normalizedText(right);
  if (Math.min(a.length, b.length) < 10) return a === b && a.length > 0;
  if (a.includes(b) || b.includes(a)) return true;
  const pairs = (s: string) => new Set(Array.from({length:s.length-1},(_,i)=>s.slice(i,i+2)));
  const x=pairs(a), y=pairs(b), overlap=[...x].filter(t=>y.has(t)).length;
  return overlap / Math.min(x.size,y.size) >= .76;
}
export function distinctArguments(camp: Camp, sources: AnalyzedSource[]) {
  const ids = new Set(sources.map(s=>s.id)), kept: Camp["evidence"] = [];
  const overviewParts = camp.claim.split(/[，。；！？]/).filter(Boolean);
  for (const evidence of camp.evidence) {
    if (!evidence.sourceIds.every(id=>ids.has(id))) continue;
    const parts = evidence.text.split(/[，。；]/).filter(Boolean);
    const distinct = parts.filter(part=>!overviewParts.some(other=>repeatsText(part,other)));
    const text = distinct.join("，");
    if (!text || repeatsText(text,camp.claim) || kept.some(e=>repeatsText(e.text,text))) continue;
    if (evidence.sourceIds.length === 1 && sources.some(s=>s.id===evidence.sourceIds[0] && normalizedText(text).length >= normalizedText(s.claim).length*.8 && repeatsText(text,s.claim))) continue;
    kept.push({...evidence,text});
  }
  return kept;
}

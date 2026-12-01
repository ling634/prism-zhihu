import type { AnalyzedSource, Camp } from "./types";

export function metrics(sources: AnalyzedSource[], camps: Camp[], hasOpposition: boolean) {
  const known = new Set(camps.flatMap(c => c.sourceIds));
  const counted = sources.filter(s => known.has(s.id) && s.stance !== "unclear");
  const counts = camps.map(c => counted.filter(s => c.sourceIds.includes(s.id)).length);
  const active = counts.filter(n => n > 0);
  let controversy: number | null = null;
  if (hasOpposition && counted.length >= 10 && active.length >= 2) {
    const entropy = -active.reduce((sum, n) => { const p = n / counted.length; return sum + p * Math.log(p); }, 0);
    controversy = Math.round(100 * entropy / Math.log(active.length));
  }
  const completeVotes = counted.length > 0 && counted.every(s => s.votes !== undefined);
  const voteTotal = counted.reduce((s, a) => s + (a.votes ?? 0), 0);
  return { total: sources.length, counted: counted.length, unknown: sources.length - counted.length, counts, controversy,
    voteShares: completeVotes && voteTotal > 0 ? camps.map(c => Math.round(100 * counted.filter(s => c.sourceIds.includes(s.id)).reduce((s, a) => s + a.votes!, 0) / voteTotal)) : null };
}

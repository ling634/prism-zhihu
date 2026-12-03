import type { AnalyzedSource, Source } from "./types";

function popularity(source: Source, maxVotes: number, neutral: number) {
  return source.votes === undefined ? neutral : Math.log1p(source.votes) / Math.log1p(Math.max(1, maxVotes));
}
export function rankSources<T extends Source>(sources: T[]): T[] {
  const maxVotes = Math.max(1, ...sources.map(s => s.votes ?? 0));
  const known = sources.filter(s => s.votes !== undefined);
  const neutral = known.length ? known.reduce((n, s) => n + popularity(s, maxVotes, 0), 0) / known.length : 0.5;
  const maxRelevance = Math.max(1 / 61, ...sources.map(s => s.retrievalScore ?? 0));
  const score = (s: T) => .85 * ((s.retrievalScore ?? maxRelevance * .5) / maxRelevance) + .15 * popularity(s, maxVotes, neutral);
  return [...sources].sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
}
export function representatives(sources: AnalyzedSource[]) {
  const ranked = rankSources(sources.filter(s => s.quality === "substantive"));
  return ranked.sort((a, b) => Number(b.evidenceType !== "none") - Number(a.evidenceType !== "none")).slice(0, 2);
}
// Reserve coverage per query angle and per question before filling by relevance.
export function diverseSample(sources: Source[], limit: number) {
  const ranked = rankSources(sources), selected: Source[] = [], seen = new Set<string>();
  const add = (s: Source) => { if (selected.length < limit && !seen.has(s.id)) { seen.add(s.id); selected.push(s); } };
  const angles = [...new Set(ranked.flatMap(s => s.queryAngles ?? []))];
  for (let round = 0; round < 2; round++) for (const angle of angles) { const s = ranked.filter(s => s.queryAngles?.includes(angle))[round]; if (s) add(s); }
  for (const question of new Set(ranked.map(s => s.questionUrl))) { const s = ranked.find(s => s.questionUrl === question); if (s) add(s); }
  ranked.forEach(add);
  return selected;
}

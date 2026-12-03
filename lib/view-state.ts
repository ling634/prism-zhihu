import type { PrismMap } from "./types";
import { metrics } from "./metrics";

export type ViewState = {
  view: "map" | "explore"; camp: string; time: "all" | "year" | "older" | "unknown";
  evidence: string; evidenceOnly: boolean; clean: boolean; expanded: string;
};
export const DEFAULT_VIEW: ViewState = { view: "map", camp: "all", time: "all", evidence: "all", evidenceOnly: false, clean: true, expanded: "" };
export function readView(search: string, campIds: string[] = []): ViewState {
  const q = new URLSearchParams(search);
  const camp = q.get("camp") || "all", expanded = q.get("expanded") || "";
  const time = q.get("time");
  return { view: q.get("view") === "explore" ? "explore" : "map",
    camp: campIds.includes(camp) ? camp : "all", expanded: campIds.includes(expanded) ? expanded : "",
    time: time === "year" || time === "older" || time === "unknown" ? time : "all",
    evidence: ["experience", "research", "policy", "reasoning", "none"].includes(q.get("evidence") || "") ? q.get("evidence")! : "all",
    evidenceOnly: q.get("evidenceOnly") === "1", clean: q.get("clean") !== "0" };
}
export function viewQuery(state: ViewState) {
  const q = new URLSearchParams({ view: state.view });
  if (state.camp !== "all") q.set("camp", state.camp);
  if (state.time !== "all") q.set("time", state.time);
  if (state.evidence !== "all") q.set("evidence", state.evidence);
  if (state.evidenceOnly) q.set("evidenceOnly", "1");
  if (!state.clean) q.set("clean", "0");
  if (state.expanded) q.set("expanded", state.expanded);
  return q.toString();
}
// Camp selection is a focus, deliberately excluded from the statistical universe.
export function sampleView(map: PrismMap, state: ViewState = DEFAULT_VIEW) {
  const cutoff = new Date(map.generatedAt).getTime() / 1000 - 365 * 86400;
  const sources = map.sources.filter(s => (!state.clean || s.quality === "substantive") &&
    (!state.evidenceOnly || s.evidenceType !== "none") && (state.evidence === "all" || state.evidence === s.evidenceType) &&
    (state.time === "all" || state.time === "unknown" && !s.editedAt || state.time === "year" && !!s.editedAt && s.editedAt >= cutoff || state.time === "older" && !!s.editedAt && s.editedAt < cutoff));
  const stats = metrics(sources, map.camps, map.hasOpposition);
  const counts = new Map(map.camps.map((c, i) => [c.id, stats.counts[i]]));
  const active = map.camps.filter(c => (counts.get(c.id) ?? 0) > 0);
  const ids = new Set(sources.map(s => s.id));
  return { sources, stats, counts, active, hidden: map.camps.filter(c => !active.includes(c)),
    unassigned: sources.filter(s => !map.camps.some(c => c.sourceIds.includes(s.id) && s.stance !== "unclear")),
    consensus: map.consensus.filter(s => s.sourceIds.every(id => ids.has(id))),
    disagreements: map.disagreements.filter(s => s.sourceIds.every(id => ids.has(id))) };
}
export function percentageShares(counts: number[]) {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return counts.map(() => 0);
  const exact = counts.map(n => n * 100 / total), shares = exact.map(Math.floor);
  const order = exact.map((n, i) => ({ i, fraction: n - shares[i] })).sort((a, b) => b.fraction - a.fraction || a.i - b.i);
  for (let i = 0, n = 100 - shares.reduce((a, b) => a + b, 0); i < n; i++) shares[order[i].i]++;
  return shares;
}
// The cross-axis only separates camps. Even four camps with the same stance
// must have distinct, non-overlapping discs; area remains proportional to share.
export function spectrumGeometry(index: number, count: number, position: number, share: number, mobile: boolean) {
  const mobileX = count <= 1 ? 170 : count === 2 ? 105 + index * 130 : count === 3 ? 85 + index * 85 : 80 + index * 60;
  const scale = mobile ? count >= 4 ? 42 : count === 3 ? 58 : 70 : 90;
  return { x: mobile ? mobileX : 145 + (position + 1) * 205,
    y: mobile ? 100 + (position + 1) * 225 : 112 + index * 130,
    radius: Math.sqrt(share) * scale };
}

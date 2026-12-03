import { PrismHome } from "@/components/prism-app";
import { DEMOS } from "@/lib/demo";
import { getHotSnapshot, getSnapshot } from "@/lib/snapshots";
import { sampleView } from "@/lib/view-state";

export default async function HomePage() {
  const snapshots = await Promise.all(DEMOS.map(d => getSnapshot(d.id)));
  return <PrismHome snapshots={snapshots.flatMap(s => { if (!s) return []; const view = sampleView(s); return [{ id: s.id, sources: s.sources.length, readable: view.sources.length, grouped: view.stats.counted, unassigned: view.stats.unknown, camps: view.active.length, generatedAt: s.generatedAt }]; })} initialHot={await getHotSnapshot()} />;
}

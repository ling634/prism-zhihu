import { PrismHome } from "@/components/prism-app";
import { DEMOS } from "@/lib/demo";
import { getHotSnapshot, getSnapshot } from "@/lib/snapshots";

export default async function HomePage() {
  const snapshots = await Promise.all(DEMOS.map(d => getSnapshot(d.id)));
  return <PrismHome snapshots={snapshots.map(s => s ? { id: s.id, sources: s.sources.length, camps: s.camps.length, generatedAt: s.generatedAt } : null).filter(s => s !== null)} initialHot={await getHotSnapshot()} />;
}

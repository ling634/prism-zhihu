import { MapView } from "@/components/prism-app";
import { getSnapshot } from "@/lib/snapshots";
import { DEMOS } from "@/lib/demo";
import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const demo = DEMOS.find(d => d.id === id);
  return { title: `${demo?.question ?? "观点地图"} · 棱镜 Prism` };
}
export default async function MapPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snapshot = await getSnapshot(id);
  return <MapView id={id} initial={snapshot ? { map: snapshot, mode: "snapshot" } : null} />;
}

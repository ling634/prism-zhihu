import { getSnapshot } from "@/lib/snapshots";
import { readMap, redisClient } from "@/lib/storage/redis";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const snapshot = await getSnapshot(id);
  if (snapshot) return Response.json({ map: snapshot, mode: "snapshot" }, { headers: { "Cache-Control": "public, max-age=3600" } });
  if (/^[a-f0-9]{24}$/.test(id)) {
    const redis = redisClient();
    if (redis) {
      try {
        const map = await readMap(redis, id);
        if (map) return Response.json({ map, mode: "cache" }, { headers: { "Cache-Control": "no-store" } });
        const stale = await readMap(redis, id, true);
        if (stale) return Response.json({ map: stale, mode: "stale", notice: "这是一份较早的地图，请留意采样时间。" });
      } catch { /* A missing cache never triggers an unbudgeted upstream request. */ }
    }
  }
  return Response.json({ error: "这份地图暂时无法读取，请回首页重新探索。" }, { status: 404 });
}

import { getSnapshot } from "@/lib/snapshots";
import { DEMOS } from "@/lib/demo";
import { redisClient } from "@/lib/storage/redis";

export async function GET() {
  const snapshots = await Promise.all(DEMOS.map(d => getSnapshot(d.id)));
  let storage = "unconfigured";
  const redis = redisClient();
  if (redis) { try { storage = await redis.ping() === "PONG" ? "ready" : "unavailable"; } catch { storage = "unavailable"; } }
  return Response.json({ status: snapshots.every(Boolean) ? "ok" : "preparing", snapshots: snapshots.filter(Boolean).length,
    live: storage === "ready" && Boolean(process.env.ZHIHU_ACCESS_SECRET) && process.env.PRISM_DISABLE_LIVE !== "1", storage },
    { headers: { "Cache-Control": "no-store" } });
}

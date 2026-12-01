import { getHotSnapshot } from "@/lib/snapshots";
import { redisClient } from "@/lib/storage/redis";
import { ZhihuClient } from "@/lib/zhihu/client";
import type { HotResponse } from "@/lib/types";

export const maxDuration = 20;
export async function GET() {
  const fallback = await getHotSnapshot();
  const redis = redisClient();
  if (!redis || !process.env.ZHIHU_ACCESS_SECRET || process.env.PRISM_DISABLE_LIVE === "1") return Response.json(fallback);
  try {
    const cached = await redis.get<HotResponse>("prism:hot");
    if (cached?.items) return Response.json({ ...cached, mode: "cache" });
    // A 1-hour lock bounds upstream calls even if requests fail or several functions start together.
    const acquired = await redis.set("prism:hot-refresh", "1", { nx: true, ex: 3600 });
    if (!acquired) return Response.json(fallback);
    const items = await new ZhihuClient(process.env.ZHIHU_ACCESS_SECRET, AbortSignal.timeout(12000)).hot();
    const hot: HotResponse = { items, fetchedAt: new Date().toISOString(), mode: "live" };
    await redis.set("prism:hot", hot, { ex: 3600 });
    return Response.json(hot);
  } catch { return Response.json(fallback); }
}

import { createHmac, randomUUID } from "node:crypto";
import { AppError, cacheId, normalizeInput } from "@/lib/input";
import { matchDemo } from "@/lib/demo";
import { getSnapshot } from "@/lib/snapshots";
import { readMap, releaseAnalysis, requireRedis, reserveAnalysis, writeMap } from "@/lib/storage/redis";
import { ZhihuClient } from "@/lib/zhihu/client";
import { analyzeSources, collectSources } from "@/lib/analysis/pipeline";
import type { Source } from "@/lib/types";
import { diverseSample } from "@/lib/ranking";

export const runtime = "nodejs";
export const maxDuration = 120;
export async function POST(request: Request) {
  let input: string;
  try {
    const origin = request.headers.get("origin");
    const requestUrl = new URL(request.url);
    const publicHost = request.headers.get("host");
    // Next may normalize the internal URL to localhost in development. The Host
    // header is the actual browser destination; arbitrary forwarded hosts are not trusted.
    if (origin && origin !== requestUrl.origin && (!publicHost || origin !== `${requestUrl.protocol}//${publicHost}`)) throw new AppError("INVALID_ORIGIN", "请从棱镜页面发起分析。", 403);
    const text = await request.text();
    if (text.length > 2048) throw new AppError("TOO_LONG", "输入过长，请精简问题。");
    let body: { question?: unknown };
    try { body = JSON.parse(text); } catch { throw new AppError("INVALID_INPUT", "请输入一个有效问题。"); }
    input = normalizeInput(body.question);
  } catch (e) {
    const error = e instanceof AppError ? e : new AppError("INVALID_INPUT", "请输入一个有效问题。");
    return Response.json({ error: error.message, code: error.code }, { status: error.status });
  }
  const demo = matchDemo(input);
  if (demo) {
    const snapshot = await getSnapshot(demo.id);
    if (snapshot) return Response.json({ map: snapshot, mode: "snapshot" });
  }
  let redis: ReturnType<typeof requireRedis>;
  const id = cacheId(input);
  const token = randomUUID();
  try {
    redis = requireRedis();
    const cached = await readMap(redis, id);
    if (cached) return Response.json({ map: cached, mode: "cache" });
    if (process.env.PRISM_DISABLE_LIVE === "1" || !process.env.ZHIHU_ACCESS_SECRET) throw new AppError("LIVE_UNAVAILABLE", "实时分析暂时不可用，三个演示和已有地图仍可阅读。", 503);
    const ip = (request.headers.get("x-vercel-forwarded-for") || request.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
    const hash = createHmac("sha256", process.env.PRISM_IP_HASH_SALT || process.env.ZHIHU_ACCESS_SECRET).update(ip).digest("hex").slice(0, 24);
    await reserveAnalysis(redis, id, hash, token);
  } catch (e) {
    // Storage outages fail closed. A matching old result is safe to serve without creating new work.
    try {
      const client = requireRedis();
      const stale = await readMap(client, id, true);
      if (stale) return Response.json({ map: stale, mode: "stale", notice: "实时分析暂不可用，正在展示此前生成的地图。" });
    } catch { /* no cache */ }
    const error = e instanceof AppError ? e : new AppError("STORAGE_UNAVAILABLE", "实时分析暂时无法连接，请先探索三个演示问题。", 503);
    return Response.json({ error: error.message, code: error.code, cacheKey: id }, { status: error.status });
  }
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let sources: Source[] = [];
      const send = (value: unknown) => { try { controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`)); } catch { /* reader left */ } };
      try {
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(90_000)]);
        const client = new ZhihuClient(process.env.ZHIHU_ACCESS_SECRET!, signal);
        const progress = (stage: string, message: string) => send({ type: "progress", stage, message });
        const collected = await collectSources(client, input, progress);
        // The live path is time-bounded; snapshots can use a larger precomputed sample.
        sources = diverseSample(collected.sources, 18);
        const map = await analyzeSources(client, input, sources, collected.queries, progress);
        await writeMap(redis, id, map);
        send({ type: "result", map, mode: "live" });
      } catch (e) {
        let stale = null;
        try { stale = await readMap(redis, id, true); } catch { /* cache unavailable */ }
        if (stale) send({ type: "result", map: stale, mode: "stale", notice: "新分析暂时失败，正在展示此前的地图。" });
        else send({ type: "error", error: e instanceof AppError ? e.message : "这次分析未能通过校验，请稍后再试。", sources: sources.map(s => ({ url: s.url, title: s.questionTitle })) });
      } finally {
        try { await releaseAnalysis(redis, id, token); } catch { /* lock has bounded expiry */ }
        try { controller.close(); } catch { /* reader left */ }
      }
    }
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}

import { createHmac, randomUUID } from "node:crypto";
import { AppError, cacheId, normalizeInput } from "@/lib/input";
import { matchDemo } from "@/lib/demo";
import { getHotSnapshot, getSnapshot } from "@/lib/snapshots";
import { draftFromMap, readDraft, readMap, releaseAnalysis, requireRedis, reserveAnalysis, writeDraft, writeMap, type AnalysisDraft } from "@/lib/storage/redis";
import { ZhihuClient } from "@/lib/zhihu/client";
import { PROMPT_VERSION, analyzeSources, collectSources } from "@/lib/analysis/pipeline";
import type { HotResponse, PrismMap, Source } from "@/lib/types";
import { diverseSample } from "@/lib/ranking";
import { cleanQuestionTitle } from "@/lib/question";
import { buildPartialMap } from "@/lib/analysis/partial";

export const runtime = "nodejs";
export const maxDuration = 120;
export async function POST(request: Request) {
  let input: string;
  let suppliedTitle: string | undefined;
  let resumeRequested = false;
  let cachedPartial: PrismMap | null = null;
  try {
    const origin = request.headers.get("origin");
    const requestUrl = new URL(request.url);
    const publicHost = request.headers.get("host");
    // Next may normalize the internal URL to localhost in development. The Host
    // header is the actual browser destination; arbitrary forwarded hosts are not trusted.
    if (origin && origin !== requestUrl.origin && (!publicHost || origin !== `${requestUrl.protocol}//${publicHost}`)) throw new AppError("INVALID_ORIGIN", "请从棱镜页面发起分析。", 403);
    const text = await request.text();
    if (text.length > 2048) throw new AppError("TOO_LONG", "输入过长，请精简问题。");
    let body: { question?: unknown; title?: unknown; resume?: unknown };
    try { body = JSON.parse(text); } catch { throw new AppError("INVALID_INPUT", "请输入一个有效问题。"); }
    input = normalizeInput(body.question);
    suppliedTitle = cleanQuestionTitle(body.title);
    resumeRequested = body.resume === true;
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
    if (input.startsWith("https://") && suppliedTitle) {
      // Browser titles are hints. Only trust a title already present in the
      // server's official hot-list cache; other pasted URLs use exact lookup.
      const hot = await redis.get<HotResponse>("prism:hot");
      const fallback = await getHotSnapshot();
      if (![...(hot?.items ?? []), ...fallback.items].some(item => item.url.split("?")[0].replace(/\/$/, "") === input && cleanQuestionTitle(item.title) === suppliedTitle)) suppliedTitle = undefined;
    }
    const cached = await readMap(redis, id);
    if (resumeRequested && cached?.analysisStatus === "partial") cachedPartial = cached;
    if (cached && !(resumeRequested && cached.analysisStatus === "partial")) {
      if (cached.question === input && suppliedTitle) {
        cached.question = suppliedTitle; cached.questionUrl = input;
        cached.sources = cached.sources.map(source => source.questionUrl === input ? {...source,questionTitle:suppliedTitle!} : source);
        await writeMap(redis, id, cached);
      }
      return Response.json({ map: cached, mode: "cache" });
    }
    if (process.env.PRISM_DISABLE_LIVE === "1" || !process.env.ZHIHU_ACCESS_SECRET) throw new AppError("LIVE_UNAVAILABLE", "实时分析暂时不可用，三个演示和已有地图仍可阅读。", 503);
    const ip = (request.headers.get("x-vercel-forwarded-for") || request.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
    const hash = createHmac("sha256", process.env.PRISM_IP_HASH_SALT || process.env.ZHIHU_ACCESS_SECRET).update(ip).digest("hex").slice(0, 24);
    await reserveAnalysis(redis, id, hash, token);
  } catch (e) {
    // Storage outages fail closed. A matching old result is safe to serve without creating new work.
    try {
      const client = requireRedis();
      const stale = await readMap(client, id, true);
      if (stale) return Response.json({ map: stale, mode: "stale", notice: e instanceof AppError ? e.message : "实时分析暂不可用，正在展示此前生成的地图。" });
    } catch { /* no cache */ }
    const error = e instanceof AppError ? e : new AppError("STORAGE_UNAVAILABLE", "实时分析暂时无法连接，请先探索三个演示问题。", 503);
    return Response.json({ error: error.message, code: error.code, cacheKey: id }, { status: error.status });
  }
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let sources: Source[] = [];
      let draft: AnalysisDraft | null = null;
      let stage = "search";
      const startedAt = Date.now();
      const send = (value: unknown) => { try { controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`)); } catch { /* reader left */ } };
      try {
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(110_000)]);
        const client = new ZhihuClient(process.env.ZHIHU_ACCESS_SECRET!, signal);
        const progress = (nextStage: string, message: string) => { stage = nextStage; send({ type: "progress", stage, message }); };
        draft = await readDraft(redis, id, PROMPT_VERSION);
        if (!draft && cachedPartial) {
          draft = draftFromMap(cachedPartial,PROMPT_VERSION);
          await writeDraft(redis,id,draft);
        }
        if (!draft) {
          const collected = await collectSources(client, input, progress, undefined, suppliedTitle);
          sources = diverseSample(collected.sources, 18);
          draft = { version: PROMPT_VERSION, question: collected.question, questionUrl: collected.questionUrl, sources, queries: collected.queries, items: [] };
          await writeDraft(redis, id, draft);
        } else { sources = draft.sources; progress("resume", "正在继续上次的整理"); }
        const activeDraft: AnalysisDraft = draft;
        const map = await analyzeSources(client, activeDraft.question, sources, activeDraft.queries, progress,
          async items => { activeDraft.items = items; await writeDraft(redis, id, activeDraft); }, activeDraft.items);
        map.id = id;
        if (activeDraft.questionUrl) map.questionUrl = activeDraft.questionUrl;
        map.pendingCount = map.sources.filter(source=>source.quality==="unreviewed").length;
        map.analysisStatus = map.pendingCount ? "partial" : "complete";
        map.groupingMode = "model";
        stage = "save";
        await writeMap(redis, id, map);
        send({ type: "result", map, mode: "live" });
      } catch (e) {
        console.warn("prism_analysis_failed", { id, stage, code: e instanceof AppError ? e.code : "ANALYSIS_ERROR", elapsedMs: Date.now() - startedAt, sourceCount: sources.length });
        if (draft && !request.signal.aborted) {
          try {
            const partial = buildPartialMap(draft.question,draft.sources,draft.items,draft.queries,PROMPT_VERSION);
            if (partial) {
              partial.id=id;
              if(draft.questionUrl)partial.questionUrl=draft.questionUrl;
              await writeMap(redis,id,partial);
              send({type:"result",map:partial,mode:"live"});
              return;
            }
          } catch (failure) { console.warn("prism_partial_save_failed",{id,code:failure instanceof AppError?failure.code:"PARTIAL_SAVE"}); }
        }
        let stale = null;
        try { stale = await readMap(redis, id, true); } catch { /* cache unavailable */ }
        if (stale) send({ type: "result", map: stale, mode: "stale", notice: "新分析暂时失败，正在展示此前的地图。" });
        else send({ type: "error", error: e instanceof AppError ? e.message : sources.length ? "已找到相关回答，观点整理暂未完成。请重试。" : "这次检索未能完成，请稍后重试。", code: e instanceof AppError ? e.code : "ANALYSIS_ERROR", stage, sources: sources.map(s => ({ url: s.url, title: s.questionTitle })) });
      } finally {
        try { await releaseAnalysis(redis, id, token); } catch { /* lock has bounded expiry */ }
        try { controller.close(); } catch { /* reader left */ }
      }
    }
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}

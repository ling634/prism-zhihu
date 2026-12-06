import { Redis } from "@upstash/redis";
import { AppError } from "../input";
import { z } from "zod";
import { extractionSchema, sourceSchema, mapSchema, type PrismMap } from "../types";
import { prepareMap, canReuseExtraction } from "../grouping";

const draftSchema = z.object({ version: z.string(), question: z.string(), questionUrl: z.string().optional(),
  sources: z.array(sourceSchema).max(18), queries: z.array(z.string()), items: z.array(extractionSchema) });
export type AnalysisDraft = z.infer<typeof draftSchema>;
export function draftFromMap(map: PrismMap, version: string): AnalysisDraft {
  return draftSchema.parse({version,question:map.question,questionUrl:map.questionUrl,sources:map.sources,queries:map.queries,
    items:map.sources.filter(source=>source.quality!=="unreviewed" && canReuseExtraction(map.question,source)).map(source=>extractionSchema.parse(source))});
}
export async function readDraft(client: Redis, id: string, version: string): Promise<AnalysisDraft | null> {
  const result = draftSchema.safeParse(await client.get(`prism:draft:${id}`));
  return result.success && result.data.version === version ? result.data : null;
}
export async function writeDraft(client: Redis, id: string, draft: AnalysisDraft) {
  await client.set(`prism:draft:${id}`, draftSchema.parse(draft), { ex: 1800 });
}

export function redisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? new Redis({ url, token, retry: { retries: 0 } }) : null;
}
export function requireRedis(): Redis {
  const client = redisClient();
  if (!client) throw new AppError("STORAGE_NOT_CONFIGURED", "实时分析尚未开放，先从三个真实演示开始探索。", 503);
  return client;
}
export function beijingDay(now = new Date()) { return new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 10); }
export const RESERVE_SCRIPT = `
if redis.call('EXISTS', KEYS[3]) == 1 then return 2 end
local daily = tonumber(redis.call('GET', KEYS[1]) or '0')
local ip = tonumber(redis.call('GET', KEYS[2]) or '0')
if daily >= tonumber(ARGV[1]) then return 3 end
if ip >= 3 then return 4 end
redis.call('SET', KEYS[3], ARGV[2], 'EX', 125)
redis.call('INCR', KEYS[1]); redis.call('EXPIRE', KEYS[1], 100000)
redis.call('INCR', KEYS[2]); redis.call('EXPIRE', KEYS[2], 660)
return 1`;
export const RELEASE_SCRIPT = `if redis.call('GET',KEYS[1]) == ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end`;
export async function reserveAnalysis(client: Redis, id: string, ipHash: string, token: string, now = new Date()) {
  const configured = Number(process.env.PRISM_DAILY_ANALYSIS_LIMIT ?? 20);
  const limit = Number.isInteger(configured) && configured >= 0 ? Math.min(20, configured) : 20;
  const slot = Math.floor(now.getTime() / 600_000);
  const code = Number(await client.eval(RESERVE_SCRIPT,
    [`prism:daily:${beijingDay(now)}`, `prism:ip:${ipHash}:${slot}`, `prism:lock:${id}`], [limit, token]));
  if (code === 2) throw new AppError("IN_PROGRESS", "这个问题正在分析，请稍后再次打开，完成后会直接读取缓存。", 409);
  if (code === 3) throw new AppError("DAILY_LIMIT", "今天的新问题分析额度已用完，三个演示和已有地图仍可阅读。", 429);
  if (code === 4) throw new AppError("RATE_LIMIT", "刚刚探索得有些快，请稍后再分析新问题。已有地图仍可阅读。", 429);
  if (code !== 1) throw new AppError("STORAGE_ERROR", "暂时无法预留分析额度，请稍后重试。", 503);
}
export async function releaseAnalysis(client: Redis, id: string, token: string) {
  await client.eval(RELEASE_SCRIPT, [`prism:lock:${id}`], [token]);
}
export async function readMap(client: Redis, id: string, stale = false): Promise<PrismMap | null> {
  const cached = await client.get(`prism:${stale ? "stale" : "map"}:${id}`);
  const result = mapSchema.safeParse(cached);
  return result.success ? prepareMap(result.data) : null;
}
export async function writeMap(client: Redis, id: string, map: PrismMap) {
  const pipeline = client.pipeline();
  pipeline.set(`prism:map:${id}`, map, { ex: 86400 });
  pipeline.set(`prism:stale:${id}`, map, { ex: 7 * 86400 });
  await pipeline.exec();
}

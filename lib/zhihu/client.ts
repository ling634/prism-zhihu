import { AppError, parseAnswerUrl } from "../input";
import type { HotItem, Source } from "../types";
import { setTimeout as delay } from "node:timers/promises";

const ORIGIN = "https://developer.zhihu.com";
type RecordValue = Record<string, unknown>;
type Envelope = { Code: number; Message: string; Data: RecordValue };

export class ZhihuClient {
  private lastModelStart = 0;
  private modelRetryAt = 0;
  constructor(private secret: string, private signal?: AbortSignal) {
    if (!secret) throw new AppError("NOT_CONFIGURED", "实时分析尚未连接，三个演示快照仍可使用。", 503);
  }
  private async fetchJson(path: string, body?: unknown, timeout = 20_000): Promise<RecordValue> {
    const signals = [AbortSignal.timeout(timeout), ...(this.signal ? [this.signal] : [])];
    let response: Response;
    try {
      response = await fetch(`${ORIGIN}${path}`, {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${this.secret}`, "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)), "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store", signal: AbortSignal.any(signals)
      });
    } catch {
      throw new AppError("UPSTREAM_TIMEOUT", "知乎服务暂时没有响应，请稍后再试；演示快照可以继续阅读。", 504);
    }
    if (!response.ok) {
      const model = path === "/v1/chat/completions";
      if (model && response.status === 429) {
        const seconds = Number(response.headers.get("Retry-After"));
        this.modelRetryAt = Date.now() + (Number.isFinite(seconds) && seconds > 0 ? Math.min(10_000, seconds * 1000) : 5000);
      }
      const message = response.status === 429 ? `${model ? "观点整理" : "知乎检索"}请求较多，请稍后重试。` :
        response.status === 401 || response.status === 403 ? `${model ? "观点整理" : "知乎检索"}服务暂时无法访问。` :
        model ? "已找到相关回答，观点整理暂未完成。请重试。" : "知乎检索暂时不可用，请稍后重试。";
      throw new AppError(`UPSTREAM_HTTP_${response.status}`, message, response.status === 429 ? 429 : 502);
    }
    let data: RecordValue;
    try { data = await response.json(); } catch (error) {
      if (signals.some(signal => signal.aborted) || error instanceof Error && error.name === "AbortError") throw new AppError("UPSTREAM_TIMEOUT", "分析等待超时，请稍后重试；已有快照仍可阅读。", 504);
      throw new AppError("UPSTREAM_FORMAT", "知乎服务返回的数据格式暂时不可用。", 502);
    }
    if (data.Code !== undefined && data.Code !== 0) {
      const code = Number(data.Code);
      throw new AppError(code === 30001 || code === 30002 ? "UPSTREAM_QUOTA" : "UPSTREAM_REJECTED",
        code === 30001 || code === 30002 ? "知乎接口当前调用受限，已有地图和演示快照仍可阅读。" : "知乎接口暂时无法完成此请求。", 503);
    }
    if (data.error) throw new AppError("MODEL_UNAVAILABLE", "分析模型暂时不可用，已有快照可以继续阅读。", 502);
    return data;
  }
  async search(query: string): Promise<Source[]> {
    const envelope = await this.fetchJson(`/api/v1/content/zhihu_search?${new URLSearchParams({ Query: query, Count: "10" })}`) as Envelope;
    const items = Array.isArray(envelope.Data?.Items) ? envelope.Data.Items as RecordValue[] : [];
    return items.flatMap((item, index) => {
      if (String(item.ContentType).toLowerCase() !== "answer" || typeof item.Url !== "string" || typeof item.ContentText !== "string" || !item.ContentText.trim()) return [];
      const parsed = parseAnswerUrl(item.Url);
      if (!parsed) return [];
      return [{ ...parsed, url: item.Url, questionTitle: String(item.Title || "相关知乎问题").replace(/\s*[-–]\s*知乎\s*$/, ""),
        summary: item.ContentText.trim().slice(0, 1200), via: "search" as const,
        retrievalScore: 1 / (61 + index), queryAngles: [query],
        ...(typeof item.AuthorAvatar === "string" && /^https:\/\/(?:[\w-]+\.)*zhimg\.com\//.test(item.AuthorAvatar) ? { avatarUrl: item.AuthorAvatar } : {}),
        ...(typeof item.AuthorName === "string" && item.AuthorName ? { author: item.AuthorName } : {}),
        ...(typeof item.VoteUpCount === "number" && item.VoteUpCount >= 0 ? { votes: Math.floor(item.VoteUpCount) } : {}),
        ...(typeof item.EditTime === "number" && item.EditTime > 0 ? { editedAt: Math.floor(item.EditTime) } : {}) }];
    });
  }
  async answers(questionUrl: string, questionTitle: string, offset = 0): Promise<{ sources: Source[]; nextOffset?: number }> {
    const envelope = await this.fetchJson(`/api/v1/content/question_answers?${new URLSearchParams({ QuestionUrl: questionUrl, Limit: "20", Offset: String(offset) })}`) as Envelope;
    const data = envelope.Data;
    const items = Array.isArray(data?.Items) ? data.Items as RecordValue[] : [];
    const sources = items.flatMap(item => {
      if (typeof item.Url !== "string" || typeof item.Summary !== "string" || !item.Summary.trim()) return [];
      const parsed = parseAnswerUrl(item.Url);
      if (!parsed || parsed.questionUrl !== questionUrl) return [];
      return [{ ...parsed, url: item.Url, questionTitle, summary: item.Summary.trim().slice(0, 1200), via: "answers" as const }];
    });
    const paging = data?.Paging as RecordValue | undefined;
    return { sources, ...(paging?.IsEnd === false && typeof paging.NextOffset === "number" && paging.NextOffset > offset ? { nextOffset: paging.NextOffset } : {}) };
  }
  async hot(): Promise<HotItem[]> {
    const envelope = await this.fetchJson("/api/v1/content/hot_list?Limit=20") as Envelope;
    const items = Array.isArray(envelope.Data?.Items) ? envelope.Data.Items as RecordValue[] : [];
    return items.flatMap(item => {
      if (typeof item.Title !== "string" || typeof item.Url !== "string" || !/^https:\/\/www\.zhihu\.com\/question\/\d+(?:\?|$)/.test(item.Url)) return [];
      return [{ title: item.Title, url: item.Url, summary: String(item.Summary || "").slice(0, 260) }];
    });
  }
  async model(prompt: string): Promise<string> {
    // Send the complete, source-bounded task unchanged as one user message.
    const content = prompt;
    if (content.length > 9000) throw new AppError("MODEL_INPUT_LIMIT", "这批资料较长，请缩小问题范围后重试。", 422);
    const wait = Math.max(0, this.lastModelStart + 3000 - Date.now(), this.modelRetryAt - Date.now());
    if (wait > 0) {
      try { await delay(wait, undefined, { signal: this.signal }); }
      catch { throw new AppError("UPSTREAM_TIMEOUT", "整理等待超时，已完成的进度会保留。", 504); }
    }
    this.lastModelStart = Date.now();
    const response = await this.fetchJson("/v1/chat/completions", { model: "zhida-fast-1p5", messages: [
      { role: "user", content }
    ], stream: false }, 85_000);
    const choices = response.choices as { message?: { content?: string } }[] | undefined;
    const text = choices?.[0]?.message?.content;
    if (!text) throw new AppError("MODEL_EMPTY", "模型没有返回可用分析，请稍后再试。", 502);
    return text;
  }
}

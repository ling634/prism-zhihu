import { createHash } from "node:crypto";

export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); }
}
export function normalizeInput(value: unknown): string {
  if (typeof value !== "string") throw new AppError("INVALID_INPUT", "请输入一个问题或知乎问题链接。");
  const input = value.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (input.length < 3 || input.length > 240) throw new AppError("INVALID_INPUT", "问题请保持在 3–240 个字以内。");
  if (/https?:|www\.|zhihu\.com|^[\w.-]+\.[a-z]{2,}\//i.test(input)) {
    let url: URL;
    try { url = new URL(input.startsWith("www.") ? `https://${input}` : input); }
    catch { throw new AppError("INVALID_URL", "请粘贴完整的知乎问题链接。"); }
    if (url.protocol !== "https:" || !["www.zhihu.com", "zhihu.com"].includes(url.hostname) || url.username || url.password || url.port || !/^\/question\/\d+\/?$/.test(url.pathname)) {
      throw new AppError("INVALID_URL", "这里只接收 https://www.zhihu.com/question/… 形式的问题链接。");
    }
    return `https://www.zhihu.com/question/${url.pathname.split("/")[2]}`;
  }
  return input;
}
export function cacheId(input: string) {
  return createHash("sha256").update(input.toLowerCase().replace(/[\s？?，,。]/g, "")).digest("hex").slice(0, 24);
}
export function parseAnswerUrl(value: string) {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || !["www.zhihu.com", "zhihu.com"].includes(u.hostname) || u.username || u.password || u.port) return null;
    const m = u.pathname.match(/^\/question\/(\d+)\/answer\/(\d+)\/?$/);
    return m ? { id: `answer:${m[2]}`, questionUrl: `https://www.zhihu.com/question/${m[1]}` } : null;
  } catch { return null; }
}

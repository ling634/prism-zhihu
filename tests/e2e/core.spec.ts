import { test, expect, type Page, type Route } from "@playwright/test";
import { DEMOS } from "../../lib/demo";
import { mapSchema } from "../../lib/types";
import { readFileSync } from "node:fs";

declare global {
  interface Window { prismTestCopied?: string[]; prismTestShared?: ShareData }
}

const snapshot = mapSchema.parse(JSON.parse(readFileSync("data/snapshots/ai-programmers.json", "utf8")));
const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => { const list: string[] = []; errors.set(page, list); page.on("pageerror", error => list.push(error.message)); });
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });
async function openFilters(page: Page) {
  const button = page.getByRole("button", { name: "筛选观点", exact: true });
  if (await button.getAttribute("aria-expanded") === "false") await button.click();
}
async function stubMap(page: Page, map = snapshot) {
  await page.route("**/api/analyze", route => route.fulfill({ json: { map, mode: "cache" } }));
  await page.route(`**/api/maps/${map.id}`, route => route.fulfill({ json: { map, mode: "cache" } }));
}
async function dismissOpening(page: Page) {
  const skip = page.getByRole("button", { name: "跳过动画" });
  if (await skip.isVisible()) await skip.click();
}

test("first visit uses a full-screen skippable cover; return visits and interests remain usable", async ({ page }) => {
  await page.clock.install(); await page.goto("/", { waitUntil: "domcontentloaded" });
  const opening = page.getByRole("dialog", { name: "棱镜开场" });
  await expect(opening).toBeVisible();
  const box = await opening.boundingBox(), viewport = page.viewportSize()!;
  expect(box?.width).toBe(viewport.width); expect(box?.height).toBe(viewport.height);
  await page.getByRole("button", { name: "跳过动画" }).click();
  await expect(opening).toHaveCount(0);
  await page.reload({ waitUntil: "domcontentloaded" }); await expect(opening).toHaveCount(0);
  await expect(page.locator(".hero-photo")).toHaveCount(0);
  await expect(page.getByText("无需登录 · 知乎官方公开摘要 · 可回到原文")).toHaveCount(0);
  await page.getByRole("button", { name: "选择兴趣", exact: true }).click();
  await page.getByRole("button", { name: "科技与工作", exact: true }).click();
  await page.getByRole("button", { name: "保存兴趣 1/3" }).click();
  await expect(page.locator(".demo-card").first()).toContainText("AI 会取代程序员");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("opening finishes within three seconds and replay can be skipped", async ({ page }) => {
  await page.clock.install(); await page.goto("/"); await page.clock.fastForward(3100);
  await expect(page.locator(".prism-opening")).toHaveCount(0);
  await page.getByRole("button", { name: "重播开场" }).click();
  await expect(page.locator(".prism-opening")).toBeVisible();
  await page.keyboard.press("Escape"); await expect(page.locator(".prism-opening")).toHaveCount(0);
});

test("reduced motion omits the opening and keeps room navigation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); await page.goto("/");
  await expect(page.locator(".prism-opening")).toHaveCount(0);
  await page.goto("/map/gap-year?camp=c1");
  await page.getByRole("button", { name: "进入这个阵营" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "返回立场光谱" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("three demos keep sample counts, proportions and question identity across views", async ({ page }) => {
  for (const [index, demo] of DEMOS.entries()) {
    await page.goto(`/map/${demo.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(demo.question);
    await expect(page.locator(".legend-item")).toHaveCount(index === 0 ? 4 : 3);
    await expect(page.locator(".spectrum-node")).toHaveCount(index === 0 ? 4 : 3);
    await expect(page.locator("#methodology>details")).not.toHaveAttribute("open");
    await page.locator("#methodology>details>summary").click();
    await expect(page.locator(".sample-ledger strong")).toHaveText(index === 0 ? ["30", "6", "24", "22", "2"] : index === 1 ? ["30", "6", "24", "20", "4"] : ["18", "4", "14", "14", "0"]);
    const ledger = await page.locator(".sample-ledger").textContent();
    await page.locator("#methodology>details>summary").click();
    await page.locator(".legend-item").nth(1).click();
    await expect(page.locator(".spectrum-preview.has-selection")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: index===0?"进入这个阵营":"进入这个分组" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog").locator(".camp-share")).not.toContainText("100%");
    await expect(page.locator(".sample-ledger")).toHaveText(ledger!);
    await page.getByRole("dialog").locator(".camp-expand").click();
    await expect(page.getByRole("dialog").locator(".camp-expand")).toHaveAttribute("aria-expanded", "true");
    await page.getByRole("button", { name: index===0?"返回立场光谱":"返回观点光谱" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "收起预览" }).click();
    const nav = page.getByRole("navigation", { name: "当前问题视图" });
    await nav.getByRole("link", { name: index===0?"阵营阅读":"分组阅读", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/map/${demo.id}\\?view=explore`));
    await expect(page.locator(".camp-card")).toHaveCount(index === 0 ? 4 : 3);
    await nav.getByRole("link", { name: index===0?"立场光谱":"观点光谱", exact: true }).click();
    await expect(page.locator(".spectrum-panel")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
});

test("a color previews without scrolling, opens on its next tap and returns to the same position", async ({ page }) => {
  await page.goto("/map/gap-year");
  const band = page.locator(".spectrum-node").first();
  await band.scrollIntoViewIfNeeded();
  // Native keyboard focus may reveal a fractional SVG edge. Measure activation
  // after focus so this checks the preview, rather than browser focus scrolling.
  await band.focus();
  const before = await page.evaluate(() => scrollY);
  await band.press("Enter");
  await expect(page.locator(".spectrum-preview.has-selection")).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(before);
  await band.press("Enter");
  const room = page.getByRole("dialog"); await expect(room).toBeVisible();
  await expect(page).toHaveURL(/room=c/);
  await room.locator(".camp-room-scroll").evaluate(element => element.scrollTo(0, 800));
  await expect(page.getByRole("button", { name: "返回立场光谱" })).toBeInViewport();
  await page.goBack(); await expect(room).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(before);
  await expect(page.locator(".spectrum-preview.has-selection")).toBeVisible();
});

test("a shared room opens directly, Escape returns within the site and filters survive", async ({ page }) => {
  await page.goto("/map/gap-year?view=map&camp=c2&room=c2&time=unknown&clean=0");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("button", { name: "返回立场光谱" })).toBeFocused();
  await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).not.toHaveURL(/room=/);
  await page.getByRole("button", { name: "收起预览" }).click();
  await openFilters(page); await expect(page.getByRole("combobox", { name: "按时间筛选" })).toHaveValue("unknown");
  await expect(page.getByRole("switch", { name: "去水过滤" })).toHaveAttribute("aria-checked", "false");
});

test("view history preserves independent scroll positions and expanded sources", async ({ page }) => {
  await page.goto("/map/gap-year?view=explore&camp=c2&expanded=c2&time=unknown&clean=0");
  await expect(page.locator(".camp-expand")).toHaveAttribute("aria-expanded", "true");
  const nav = page.getByRole("navigation", { name: "当前问题视图" });
  async function tab(name: string) {
    const link = nav.getByRole("link", { name, exact: true });
    const box = await link.boundingBox(); if (!box) throw Error("Missing navigation");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  await page.evaluate(() => scrollTo(0, 550)); await page.waitForTimeout(120); await tab("立场光谱");
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(10);
  await page.evaluate(() => scrollTo(0, 280)); await page.waitForTimeout(120); await tab("阵营阅读");
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(500);
  await expect(page.locator(".camp-expand")).toHaveAttribute("aria-expanded", "true");
  await page.goBack(); await expect(page).toHaveURL(/view=map/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(250);
  await page.goForward(); await expect(page).toHaveURL(/view=explore/);
});

test("hot questions transport their titles and separate original-copy from analysis-share", async ({ page }) => {
  const map = { ...snapshot, id: "round2-hot", question: "人形机器人是否需要完全自主？", questionUrl: "https://www.zhihu.com/question/2111748960641738369" };
  await page.addInitScript(() => {
    window.prismTestCopied = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (value: string) => { window.prismTestCopied?.push(value); } } });
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
  });
  await page.route("**/api/hot", route => route.fulfill({ json: { items: [{ title: map.question, url: map.questionUrl }], mode: "live", fetchedAt: new Date().toISOString() } }));
  await stubMap(page, map);
  let payload: { question: string; title: string } | undefined;
  await page.route("**/api/analyze", route => { payload = route.request().postDataJSON(); return route.fulfill({ json: { map, mode: "cache" } }); });
  await page.goto("/"); await dismissOpening(page);
  await page.getByRole("button", { name: new RegExp(map.question.replace(/[？?]/g, "")) }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(map.question);
  expect(payload).toEqual({ question: map.questionUrl, title: map.question });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "复制原问题链接" }).click();
  await expect(page.locator(".copy-status")).toContainText("原问题链接已复制");
  await page.getByRole("button", { name: "分享棱镜分析" }).click();
  const copied = await page.evaluate(() => window.prismTestCopied!);
  expect(copied[0]).toBe(map.questionUrl); expect(copied[1]).toContain("/map/round2-hot?view=map");
});

test("clipboard-denied browsers offer a small selectable URL, and native share includes the room", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw Error("denied"); } } });
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
  });
  await page.goto("/map/gap-year");
  await page.getByRole("button", { name: "分享棱镜分析" }).click();
  await expect(page.getByRole("textbox", { name: "棱镜分析链接 · 长按或选中复制" })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "收起复制链接" }).click();
  await page.locator(".legend-item").first().click(); await page.getByRole("button", { name: "进入这个阵营" }).click();
  await page.evaluate(() => Object.defineProperty(navigator, "share", { configurable: true, value: async (data: ShareData) => { window.prismTestShared = data; } }));
  await page.getByRole("dialog").getByRole("button", { name: "分享棱镜分析" }).click();
  const shared = await page.evaluate(() => window.prismTestShared!);
  expect(shared.url).toContain("room="); expect(shared.url).not.toContain("zhihu.com");
});

test("method questions use paths, conditions and preparation without support/opposition labels", async ({ page }) => {
  const labels = ["远程雇佣", "自由职业", "先准备技能", "逐步试住"];
  const map = { ...snapshot, id: "round2-method", question: "怎么成为一个数字游民", questionKind: "method" as const, overview: "先建立稳定收入，再选择适合自己的移动生活路径。", hasOpposition: false,
    camps: snapshot.camps.map((camp, index) => ({ ...camp, label: labels[index], claim: "先积累可远程交付的能力与稳定收入。", evidence: [{ text: "准备收入缓冲和交付能力。", sourceIds: [camp.sourceIds[0]] }] })),
    sources: snapshot.sources.map(source => ({ ...source, stance: "approach" as const })) };
  await stubMap(page, map); await page.goto("/"); await dismissOpening(page);
  await page.getByRole("textbox").fill(map.question); await page.getByRole("button", { name: "展开观点", exact: true }).click();
  await expect(page.getByRole("heading", { name: "路径光谱", exact: true })).toBeVisible();
  await expect(page.getByText("倾向支持", { exact: true })).toHaveCount(0);
  await expect(page.getByText("倾向反对", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "出发前，都需要什么" })).toBeVisible();
  await page.locator(".legend-item").first().click(); await page.getByRole("button", { name: "进入这个路径" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "做法与条件" })).toBeVisible();
  await page.getByRole("button", { name: "返回路径光谱" }).click(); await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("partial results stay readable and continue updates the same page", async ({page}) => {
  const pendingId=snapshot.sources[0].id;
  const base={...snapshot,id:"round2-partial",question:"怎么成为一个数字游民",questionKind:"method" as const,hasOpposition:false,consensus:[],disagreements:[],nextQuestions:[]};
  const partial={...base,analysisStatus:"partial" as const,pendingCount:1,groupingMode:"topic_rules" as const,
    sources:base.sources.map(source=>source.id===pendingId?{...source,stance:"unclear" as const,quality:"unreviewed" as const,claim:"",condition:"",quote:"",evidenceType:"none" as const,qualityReason:"这条摘要还在等待整理。"}:source),
    camps:base.camps.map(camp=>({...camp,sourceIds:camp.sourceIds.filter(id=>id!==pendingId),representativeIds:camp.representativeIds.filter(id=>id!==pendingId),evidence:camp.evidence.filter(item=>!item.sourceIds.includes(pendingId))}))};
  await page.route("**/api/maps/round2-partial",route=>route.fulfill({json:{map:partial,mode:"cache"}}));
  let payload:{question:string;resume:boolean}|undefined;
  await page.route("**/api/analyze",route=>{payload=route.request().postDataJSON();return route.fulfill({json:{map:{...base,analysisStatus:"complete",pendingCount:0,groupingMode:"model"},mode:"live"}});});
  await page.goto("/map/round2-partial");
  await expect(page.getByRole("button",{name:"继续整理",exact:true})).toBeVisible();
  await expect(page.locator(".partial-analysis")).toContainText("还有 1 条摘要待整理");
  await page.locator(".unassigned-section>details>summary").click();
  await expect(page.locator(".unassigned-section")).toContainText("暂未整理");
  await page.getByRole("button",{name:"继续整理",exact:true}).click();
  await expect(page.locator(".partial-analysis")).toHaveCount(0);
  await expect(page.getByRole("heading",{level:1})).toHaveText(base.question);
  await expect(page).toHaveURL(/map\/round2-partial/);
  expect(payload?.resume).toBe(true);expect(payload?.question).toBe(base.question);
});

test("change-question validation, alternate camp and common sources have visible results", async ({ page }) => {
  await page.goto("/map/gap-year");
  await page.getByRole("button", { name: "换个问题", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "你想看清什么问题" })).toBeFocused();
  await page.getByRole("button", { name: "展开观点", exact: true }).click(); await expect(page.locator(".error-panel")).toContainText("3–240");
  await page.getByRole("textbox").fill("https://127.0.0.1/question/123");
  await page.getByRole("button", { name: "展开观点", exact: true }).click(); await expect(page.locator(".error-panel")).toContainText("这里只接收");
  await page.getByRole("button", { name: "读另一个阵营", exact: true }).click(); await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "返回立场光谱" }).click(); await expect(page.getByRole("dialog")).toHaveCount(0);
  const previewClose = page.getByRole("button", { name: "收起预览" });
  if (await previewClose.isVisible()) await previewClose.click();
  await page.locator(".spectrum-footnote button").click(); await expect(page.locator("#consensus-panel")).toBeFocused();
  await expect(page.locator(".ground-item.highlight")).toHaveCount(1);
});

test("filtering has an explained empty state and can recover the full sample", async ({ page }) => {
  await page.goto("/map/running-knees"); await page.getByRole("button", { name: "恢复全样本查看分歧" }).click(); await openFilters(page);
  await expect(page.getByRole("switch", { name: "去水过滤" })).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".disagreement-item")).toHaveCount(3);
  await page.getByRole("combobox", { name: "按论据类型筛选" }).selectOption("policy");
  await expect(page.locator(".empty-filter")).toBeVisible(); await expect(page.locator(".spectrum-node")).toHaveCount(0);
  await page.getByRole("button", { name: "重置筛选", exact: true }).first().click(); await expect(page.locator(".spectrum-node")).toHaveCount(3);
});

test("quota, cancellation, stream errors and successful results keep controls usable", async ({ page }) => {
  await page.goto("/map/gap-year");
  await page.route("**/api/analyze", route => route.fulfill({ status: 429, json: { error: "今天的新问题分析额度已用完，演示仍可阅读。" } }));
  const next = page.locator(".next-questions .question-action").first();
  await next.locator(".question-action-button").click(); await expect(next.getByRole("alert")).toContainText("额度");
  await expect(next.locator(".question-action-button")).toBeEnabled();
  await page.unroute("**/api/analyze"); let pending: Route | undefined;
  await page.route("**/api/analyze", route => { pending = route; });
  await next.getByRole("button", { name: "重试", exact: true }).click(); await expect(next.getByRole("status")).toContainText("正在连接");
  await next.getByRole("button", { name: "取消", exact: true }).click(); await expect(next.getByRole("alert")).toContainText("已取消");
  await pending?.abort().catch(() => {}); await page.unroute("**/api/analyze");
  await page.route("**/api/analyze", route => route.fulfill({ contentType: "application/x-ndjson", body: '{"type":"progress","message":"正在整理路径"}\n{"type":"error","error":"已找到相关回答，观点整理暂未完成。请重试。","sources":[]}\n' }));
  await next.getByRole("button", { name: "重试", exact: true }).click(); await expect(next.getByRole("alert")).toContainText("整理暂未完成");
  await page.unroute("**/api/analyze"); await stubMap(page);
  await next.getByRole("button", { name: "重试", exact: true }).click(); await expect(page).toHaveURL(/map\/ai-programmers/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("AI 会取代程序员");
});

test("request timeout restores controls", async ({ page }) => {
  await page.goto("/map/gap-year"); await page.clock.install(); let pending: Route | undefined;
  await page.route("**/api/analyze", route => { pending = route; });
  const next = page.locator(".next-questions .question-action").first(); await next.locator(".question-action-button").click();
  await expect(next.getByRole("status")).toBeVisible(); await page.clock.fastForward(116000);
  await expect(next.getByRole("alert")).toContainText("等待超时"); await expect(next.locator(".question-action-button")).toBeEnabled();
  await pending?.abort().catch(() => {});
});

test("all demo views and rooms work offline after the first online prewarm", async ({ page, context }) => {
  test.skip(!!process.env.PRISM_E2E_DEV, "Service worker runs in production");
  await page.goto("/"); await dismissOpening(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise<void>(resolve => navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), { once: true })); });
  await context.setOffline(true);
  for (const demo of DEMOS) {
    await page.goto(`/map/${demo.id}?view=map&time=unknown`); await expect(page.getByRole("heading", { level: 1 })).toHaveText(demo.question);
    await page.locator(".legend-item").first().click(); await page.getByRole("button", { name: demo.id==="gap-year"?"进入这个阵营":"进入这个分组" }).click();
    await expect(page.getByRole("dialog")).toBeVisible(); await page.getByRole("button", { name: demo.id==="gap-year"?"返回立场光谱":"返回观点光谱" }).click(); await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "收起预览" }).click(); await openFilters(page);
    await page.getByRole("switch", { name: "去水过滤" }).click(); await expect(page.getByRole("switch", { name: "去水过滤" })).toHaveAttribute("aria-checked", "false");
    await page.getByRole("navigation", { name: "当前问题视图" }).getByRole("link", { name: demo.id==="gap-year"?"阵营阅读":"分组阅读", exact: true }).click(); await expect(page.locator(".camp-card").first()).toBeVisible();
  }
  await context.setOffline(false);
});


test("classification keeps the prism fan and color entry without inventing a stance axis", async ({page}) => {
  const family=mapSchema.parse(JSON.parse(readFileSync("tests/fixtures/family-life.json","utf8")));
  await page.route(`**/api/maps/${family.id}`,route=>route.fulfill({json:{map:family,mode:"cache"}}));
  await page.goto(`/map/${family.id}?view=map`);
  await expect(page.getByRole("heading",{name:"分类光谱",exact:true})).toBeVisible();
  await expect(page.locator(".spectrum-fan")).toHaveCount(1);
  await expect(page.locator(".spectrum-axis")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/倾向支持|倾向反对|有条件成立/);
  const band=page.locator(".spectrum-node").first();
  await band.focus();const before=await page.evaluate(()=>scrollY);
  await band.press("Enter");
  await expect(page.locator(".spectrum-preview.has-selection")).toBeInViewport();
  expect(await page.evaluate(()=>scrollY)).toBe(before);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await band.press("Enter");
  const room=page.getByRole("dialog");await expect(room).toBeVisible();
  const motion=await room.evaluate(e=>({name:getComputedStyle(e).animationName,wash:getComputedStyle(e.querySelector(".room-color-wash")!).backgroundColor}));
  expect(motion.name).toBe("room-enter");expect(motion.wash).not.toBe("rgba(0, 0, 0, 0)");
  await expect(room.getByRole("heading",{level:1})).toHaveText(family.question);
  await expect(page.getByRole("button",{name:"返回分类光谱"})).toBeInViewport();
  await page.getByRole("button",{name:"返回分类光谱"}).click();
  await expect(room).toHaveCount(0);expect(await page.evaluate(()=>scrollY)).toBe(before);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

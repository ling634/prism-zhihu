import { test, expect } from "@playwright/test";
import { DEMOS } from "../../lib/demo";

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem("prism-onboarded", "true")); });
test("homepage and all three real demo maps work without login", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("不止一种");
  for (const demo of DEMOS) {
    await page.goto(`/map/${demo.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(demo.question);
    await expect(page.locator(".camp-card").first()).toBeVisible();
    await expect(page.getByText("真实演示快照", { exact: true })).toBeVisible();
    await expect(page.locator(".source-bottom a").first()).toHaveAttribute("href", /https:\/\/www\.zhihu\.com\/question\/\d+\/answer\/\d+/);
    const switch_ = page.getByRole("switch", { name: "去水过滤" });
    await switch_.click(); await expect(switch_).toHaveAttribute("aria-checked", "false");
    await page.getByRole("combobox", { name: "按时间筛选" }).selectOption("unknown");
    await expect(page.locator(".map-statline")).toContainText("当前显示");
    await page.getByRole("button", { name: "重置筛选" }).click();
    await expect(switch_).toHaveAttribute("aria-checked", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  }
  expect(errors).toEqual([]);
});
test("invalid URLs and unavailable live services show actionable errors", async ({ page }) => {
  await page.goto("/"); await page.getByRole("textbox", { name: "你想看清什么问题" }).fill("https://127.0.0.1/question/123");
  await page.getByRole("button", { name: "看清分歧", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("这里只接收");
  await page.route("**/api/analyze", route => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "实时分析暂时不可用，三个演示和已有地图仍可阅读。" }) }));
  await page.getByRole("textbox", { name: "你想看清什么问题" }).fill("如何理解不同的职业选择？"); await page.getByRole("button", { name: "看清分歧", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("演示");
  await page.getByRole("link", { name: "先试试已缓存的 Gap year 演示" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(DEMOS[0].question);
});
test("interest choices and reading history remain on the device", async ({ page }) => {
  await page.goto("/"); await page.getByRole("button", { name: "选择兴趣", exact: true }).click();
  await page.getByRole("button", { name: "科技与工作", exact: true }).click();
  await page.getByRole("button", { name: "开始探索 1/3" }).click();
  await expect(page.locator(".demo-card").first()).toContainText(DEMOS[1].question);
  await page.goto("/map/gap-year"); await page.locator(".camp-expand").first().click();
  await page.goto("/"); await expect(page.locator(".returning-reader")).toBeVisible();
});
test("all three cached demo pages remain interactive after disconnecting", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const ready = await navigator.serviceWorker.ready;
    if (ready.active?.state !== "activated") await new Promise<void>(resolve => ready.active?.addEventListener("statechange", () => { if (ready.active?.state === "activated") resolve(); }));
  });
  await context.setOffline(true);
  for (const demo of DEMOS) {
    await page.goto(`/map/${demo.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(demo.question);
    await page.getByRole("switch", { name: "去水过滤" }).click();
    await expect(page.getByRole("switch", { name: "去水过滤" })).toHaveAttribute("aria-checked", "false");
  }
  await context.setOffline(false);
});

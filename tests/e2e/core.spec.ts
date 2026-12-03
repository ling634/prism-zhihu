import { test, expect, type Route, type Page } from "@playwright/test";
import { DEMOS } from "../../lib/demo";
import { readFileSync } from "node:fs";

const snapshot = JSON.parse(readFileSync("data/snapshots/ai-programmers.json", "utf8"));
async function openFilters(page:Page) { const b=page.getByRole("button",{name:"筛选观点",exact:true});if(await b.isVisible()&&await b.getAttribute("aria-expanded")==="false")await b.click(); }
test("first visit is unblocked; introduction skips once; interests are optional", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-03T08:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-03T08:00:01Z"));
  await page.goto("/", {waitUntil:"domcontentloaded"});
  await expect(page.getByRole("heading", {level:1})).toContainText("让理由");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", {name:"跳过动画"})).toBeVisible();
  await page.clock.resume();
  await page.getByRole("button", {name:"跳过动画"}).click();
  await expect(page.getByRole("button", {name:"跳过动画"})).toHaveCount(0);
  await page.reload({waitUntil:"domcontentloaded"});
  await expect(page.locator(".prism-intro")).not.toHaveClass(/playing/);
  await page.getByRole("button", {name:"选择兴趣",exact:true}).click();
  await page.getByRole("button", {name:"科技与工作",exact:true}).click();
  await page.getByRole("button", {name:"保存兴趣 1/3"}).click();
  await expect(page.locator(".demo-card").first()).toContainText("AI 会取代程序员");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await page.screenshot({path:`artifacts/final-spectrum-home-${test.info().project.name}.png`,fullPage:true});
});
test("reduced motion uses a static first frame", async ({page}) => {
  await page.emulateMedia({reducedMotion:"reduce"});await page.goto("/");
  await expect(page.locator(".prism-intro")).not.toHaveClass(/playing/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(()=>localStorage.getItem("prism-intro-v1"))).toBe("true");
});
test("three demo maps keep counts, nodes and question identity across views", async ({page})=>{
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  for(const [i,d] of DEMOS.entries()){
    await page.goto(`/map/${d.id}`);await expect(page.getByRole("heading",{level:1})).toHaveText(d.question);
    await expect(page.locator(".spectrum-node:visible")).toHaveCount(i===0?4:3);
    await expect(page.locator(".sample-ledger strong")).toHaveText(i===0?["30","6","24","22","2"]:i===1?["30","6","24","20","4"]:["18","4","14","14","0"]);
    const ledger=(await page.locator(".sample-ledger").textContent())!;
    const second=page.locator(".legend-item").nth(1);await second.click();
    await expect(page).toHaveURL(new RegExp(`/map/${d.id}\\?.*camp=c2`));
    await expect(page.locator(".camp-share")).not.toContainText("100%");
    await expect(page.locator(".sample-ledger")).toHaveText(ledger);
    const nav=page.getByRole("navigation",{name:"当前问题视图"});
    await nav.getByRole("link",{name:"探索问题",exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/map/${d.id}\\?view=explore`));
    await expect(page.locator(".camp-expand")).toHaveAttribute("aria-expanded","true");
    await nav.getByRole("link",{name:"观点地图",exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/map/${d.id}\\?view=map`));
    await expect(page.locator(".camp-card")).toHaveCount(1);
    await expect(page.locator(".camp-expand")).toHaveAttribute("aria-expanded","true");
    await page.reload();await openFilters(page);await expect(page.getByRole("combobox",{name:"按阵营筛选"})).toHaveValue("c2");
    await expect(page.locator(".camp-expand")).toHaveAttribute("aria-expanded","true");
    await page.getByRole("button",{name:"重置筛选",exact:true}).click();
    await expect(page.getByRole("switch",{name:"去水过滤"})).toHaveAttribute("aria-checked","true");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
    if(d.id==="running-knees"){const toggle=page.getByRole("button",{name:"筛选观点",exact:true});if(await toggle.isVisible())await toggle.click();await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:`artifacts/final-spectrum-map-${test.info().project.name}.png`,fullPage:true});}
  }
  expect(errors).toEqual([]);
});
test("URL, history and independent scroll positions survive view switching",async({page,isMobile})=>{
  await page.goto("/map/gap-year?view=explore&camp=c2&expanded=c2&time=unknown&clean=0");
  await openFilters(page);await expect(page.getByRole("combobox",{name:"按时间筛选"})).toHaveValue("unknown");
  const nav=page.getByRole("navigation",{name:"当前问题视图"});
  // Locator.click scrolls sticky links into their original document position in
  // Chromium. Tap the actually visible header, as a human would, instead.
  async function clickVisibleTab(name:string) {
    const link=nav.getByRole("link",{name,exact:true});await expect(link).toBeVisible();
    const box=await link.boundingBox();if(!box)throw Error("Missing tab");expect(box.y).toBeGreaterThanOrEqual(0);
    if(isMobile)await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
    else await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
  }
  await page.evaluate(()=>window.scrollTo(0,550));await page.waitForTimeout(150);
  await clickVisibleTab("观点地图");
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeLessThan(10);
  await page.evaluate(()=>window.scrollTo(0,300));await page.waitForTimeout(150);
  await clickVisibleTab("探索问题");
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(500);
  await page.goBack();await expect(page).toHaveURL(/view=map/);
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(250);
  await page.goForward();await expect(page).toHaveURL(/view=explore/);
  await expect(page.getByRole("switch",{name:"去水过滤"})).toHaveAttribute("aria-checked","false");
});
test("change question, validation, other side and common ground have visible results",async({page})=>{
  await page.goto("/map/running-knees");await openFilters(page);
  await page.getByRole("button",{name:"换个问题",exact:true}).click();
  await expect(page.getByRole("textbox",{name:"你想看清什么问题"})).toBeFocused();
  await page.getByRole("button",{name:"展开观点",exact:true}).click();
  await expect(page.locator(".error-panel")).toContainText("3–240");
  await page.getByRole("textbox",{name:"你想看清什么问题"}).fill("https://127.0.0.1/question/123");
  await page.getByRole("button",{name:"展开观点",exact:true}).click();
  await expect(page.locator(".error-panel")).toContainText("这里只接收");
  await page.getByRole("button",{name:"读另一个阵营",exact:true}).click();
  await expect(page).toHaveURL(/view=explore&camp=c2/);
  await expect(page.locator("#camp-c2")).toBeFocused();
  await expect(page.locator(".interaction-notice")).toContainText("已打开");
  await page.getByRole("navigation",{name:"当前问题视图"}).getByRole("link",{name:"观点地图",exact:true}).click();
  await page.locator(".consensus-edge:visible").first().focus();await page.keyboard.press("Enter");
  await expect(page.locator("#consensus-panel")).toBeFocused();
  await expect(page.locator(".ground-item.highlight")).toHaveCount(1);
});
test("full-sample recovery changes filtering and empty filters are explained",async({page})=>{
  await page.goto("/map/running-knees");await openFilters(page);await page.getByRole("button",{name:"恢复全样本查看分歧"}).click();
  await expect(page.getByRole("switch",{name:"去水过滤"})).toHaveAttribute("aria-checked","false");
  await expect(page.locator(".disagreement-item")).toHaveCount(3);
  await page.getByRole("combobox",{name:"按论据类型筛选"}).selectOption("policy");
  await expect(page.locator(".empty-filter")).toBeVisible();
  await expect(page.locator(".spectrum-node:visible")).toHaveCount(0);
  await page.getByRole("button",{name:"重置筛选",exact:true}).first().click();
  await expect(page.locator(".spectrum-node:visible")).toHaveCount(3);
});
test("next question handles quota, cancellation, stream error and successful result",async({page})=>{
  await page.goto("/map/gap-year");
  await page.route("**/api/analyze",r=>r.fulfill({status:429,contentType:"application/json",body:JSON.stringify({error:"今天的新问题分析额度已用完，演示仍可阅读。"})}));
  const next=page.locator(".next-questions .question-action").first();
  await next.locator(".question-action-button").click();await expect(next.getByRole("alert")).toContainText("额度");
  await expect(next.locator(".question-action-button")).toBeEnabled();
  await page.unroute("**/api/analyze");let pending:Route|undefined;
  await page.route("**/api/analyze",r=>{pending=r;});
  await next.getByRole("button",{name:"重试",exact:true}).click();await expect(next.getByRole("status")).toContainText("正在连接");
  await next.getByRole("button",{name:"取消",exact:true}).click();await expect(next.getByRole("alert")).toContainText("已取消");
  await pending?.abort().catch(()=>{});await page.unroute("**/api/analyze");
  await page.route("**/api/analyze",r=>r.fulfill({contentType:"application/x-ndjson",body:'{"type":"progress","message":"正在核验来源"}\n{"type":"error","error":"模型返回格式异常，请重试。"}\n'}));
  await next.getByRole("button",{name:"重试",exact:true}).click();await expect(next.getByRole("alert")).toContainText("格式异常");
  await page.unroute("**/api/analyze");
  await page.route("**/api/analyze",r=>r.fulfill({contentType:"application/x-ndjson",body:JSON.stringify({type:"result",map:snapshot,mode:"cache"})+'\n'}));
  await next.getByRole("button",{name:"重试",exact:true}).click();await expect(page).toHaveURL(/map\/ai-programmers/);await expect(page.getByRole("heading",{level:1})).toContainText("AI 会取代程序员");
});
test("request timeout restores controls instead of waiting indefinitely",async({page})=>{
  await page.goto("/map/gap-year");await page.clock.install();let pending:Route|undefined;
  await page.route("**/api/analyze",r=>{pending=r;});
  const next=page.locator(".next-questions .question-action").first();await next.locator(".question-action-button").click();await expect(next.getByRole("status")).toBeVisible();
  await page.clock.fastForward(96_000);await expect(next.getByRole("alert")).toContainText("等待超时");await expect(next.locator(".question-action-button")).toBeEnabled();await pending?.abort().catch(()=>{});
});
test("all demo views with query filters work after the first online prewarm",async({page,context})=>{
  test.skip(!!process.env.PRISM_E2E_DEV,"Service worker only runs in production");
  await page.goto("/");await page.evaluate(async()=>{const r=await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise<void>(resolve=>navigator.serviceWorker.addEventListener("controllerchange",()=>resolve(),{once:true}));await r.active?.state;});
  await context.setOffline(true);
  for(const d of DEMOS){
    await page.goto(`/map/${d.id}?view=explore&time=unknown`);await expect(page.getByRole("heading",{level:1})).toHaveText(d.question);
    await openFilters(page);await expect(page.getByRole("combobox",{name:"按时间筛选"})).toHaveValue("unknown");
    await page.getByRole("navigation",{name:"当前问题视图"}).getByRole("link",{name:"观点地图",exact:true}).click();
    await expect(page.locator(".spectrum:visible")).toBeVisible();await page.getByRole("switch",{name:"去水过滤"}).click();await expect(page.getByRole("switch",{name:"去水过滤"})).toHaveAttribute("aria-checked","false");
  }
  await context.setOffline(false);
});

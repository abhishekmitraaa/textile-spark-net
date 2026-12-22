/**
 * Save, Share and the other pop-ups are real bottom sheets on a phone (2026-12-02; they "looked like desktop
 * pop-ups"). <PhoneSheet>: slides up with no zoom, a grab handle, swipe down and Back close it, no corner X; a
 * touch tablet gets the sheet too; a laptop keeps the centred dialog. Local stack only.
 */
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount, sql, watchErrors } from "./stack";

const tag = Date.now().toString(36);
let seller = "";
let product = "";
let video = "";
const buyers: string[] = [];

test.beforeAll(async () => {
  seller = (await freshAccount(`ps${tag}`, { seller: true })).id;
  sql(`with p as (insert into public.products (vendor_id, name, status, price_value, fabric, gsm, sizes, gender,
                    customization_available, category_id)
                  values ('${seller}', 'PS ${tag} bra', 'live', 185, 'Cotton', '180', '{32B,34C}', 'women', true,
                    (select id from public.categories where name = 'Bras' limit 1)) returning id)
       insert into public.product_images (product_id, url, position) select id, '${BUYER_URL}/icon-192.png', 0 from p;
       insert into public.product_videos (vendor_id, category, brand_line, price, status, views_count, thumbnail_url)
       values ('${seller}', 'Shirts', 'PS ${tag} video', '₹99', 'live', 5, '${BUYER_URL}/icon-192.png');`);
  product = sql(`select id from public.products where name = 'PS ${tag} bra'`);
  video = sql(`select id from public.product_videos where brand_line = 'PS ${tag} video'`);
});

test.afterAll(() => {
  if (!seller) return;
  sql(`delete from public.product_videos where vendor_id = '${seller}';
       delete from public.product_reviews where product_id = '${product}';
       delete from public.rfqs where vendor_id = '${seller}';
       delete from public.product_images where product_id = '${product}';
       delete from public.products where vendor_id = '${seller}';`);
});

type Shape = "phone" | "tablet" | "desktop";
const SCREENS: Record<Shape, { width: number; height: number; touch: boolean }> = {
  phone: { width: 390, height: 844, touch: true },
  tablet: { width: 820, height: 1180, touch: true },
  desktop: { width: 1440, height: 900, touch: false },
};

async function open(browser: Browser, shape: Shape) {
  const buyer = await freshAccount(`psbuyer${tag}`);
  buyers.push(buyer.id);
  const { width, height, touch } = SCREENS[shape];
  const ctx = await contextWithSession(browser, buyer.session, { width, height }, touch);
  const page = await ctx.newPage();
  return { buyer, ctx, page, errors: watchErrors(page) };
}

const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

/** A phone's sheet at rest: on the bottom edge, not scaled, a 36 x 4 handle, no corner X. */
async function expectSheet(sheet: Locator) {
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute("data-phone-sheet", "");
  await expect.poll(() => sheet.evaluate((el) => ({
    moving: el.getAnimations().some((a) => a.playState === "running"),
    gap: Math.round(window.innerHeight - el.getBoundingClientRect().bottom),
    transform: getComputedStyle(el).transform.replace("matrix(1, 0, 0, 1, 0, 0)", "none"),
  }))).toEqual({ moving: false, gap: 0, transform: "none" });
  const handle = await sheet.locator("[data-drawer-handle]").boundingBox();
  expect([Math.round(handle!.width), Math.round(handle!.height)]).toEqual([36, 4]);
  await expect(sheet.locator(":scope > button.absolute")).toHaveCount(0);
  const inside = await sheet.evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 0.5 && r.top >= 0; });
  expect(inside).toBe(true);
}

/** The wide screen's dialog: centred, with its corner X. */
async function expectDialog(page: Page, dialog: Locator) {
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toHaveAttribute("data-phone-sheet", "");
  await expect.poll(() => dialog.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [Math.round(r.left + r.width / 2 - window.innerWidth / 2), Math.round(r.top + r.height / 2 - window.innerHeight / 2)]
      .every((d) => Math.abs(d) <= 2);
  })).toBe(true);
  await expect(dialog.locator(":scope > button.absolute")).toHaveCount(1);
  await expect(page.locator("[data-vaul-drawer]")).toHaveCount(0);
}

/** A finger dragging from the top of `from` by (dx, dy), through the browser's own touch handling. */
async function drag(page: Page, from: Locator, dx: number, dy: number) {
  await page.waitForTimeout(600); // vaul ignores a drag in a sheet's first half second
  const box = (await from.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + Math.min(box.height / 2, 12);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 12; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / 12, y: y + (dy * i) / 12 }] });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

const swipeDown = (page: Page, from: Locator) => drag(page, from, 0, 420);

/** Nothing left of the overlay: the page takes taps again. */
async function expectPageFree(page: Page) {
  await expect(page.locator("[data-vaul-overlay]")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).pointerEvents)).toBe("auto");
}

const productUrl = () => new RegExp(`/product/${product}$`);

/** The product page, with a page before it in history, so a spare overlay entry would show. */
async function gotoProduct(page: Page) {
  await page.goto(`${BUYER_URL}/profile`);
  await expect(page).toHaveURL(/\/profile$/);
  await page.goto(`${BUYER_URL}/product/${product}`);
  await expect(page.getByRole("button", { name: "Save product" }).first()).toBeVisible({ timeout: 30_000 });
}

test("phone: Save and Share are bottom sheets that swipe and Back close", async ({ browser }) => {
  test.setTimeout(150_000);
  const { ctx, page, errors } = await open(browser, "phone");
  await gotoProduct(page);

  for (const [button, id] of [["Save product", "save-to-folder"], ["Share", "share-sheet"]] as const) {
    const trigger = page.getByRole("button", { name: button, exact: true }).first();
    const sheet = page.getByTestId(id);

    await trigger.click();
    await expectSheet(sheet);
    await shot(page, `${id}-phone`);
    await swipeDown(page, sheet.getByRole("heading"));
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(productUrl());
    await expectPageFree(page);

    await trigger.click();
    await expectSheet(sheet);
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(productUrl());
    await expectPageFree(page);

    // A tap on the dimmed page closes it.
    await trigger.click();
    await expectSheet(sheet);
    await page.touchscreen.tap(195, 60);
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(productUrl());
  }

  // Share's row of destinations swipes sideways; a swipe down from it closes the sheet, and so does its text Close.
  const share = page.getByTestId("share-sheet");
  await page.getByRole("button", { name: "Share", exact: true }).first().click();
  await expectSheet(share);
  const row = share.locator("[data-share-row]");
  await drag(page, share.locator('[data-share="facebook"]'), -220, 0);
  await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(40);
  await expectSheet(share);
  await row.evaluate((el) => el.scrollTo({ left: 0 }));
  await swipeDown(page, share.locator('[data-share="copy"]'));
  await expect(share).toHaveCount(0);
  await page.getByRole("button", { name: "Share", exact: true }).first().click();
  await expectSheet(share);
  await share.getByRole("button", { name: "Close" }).click();
  await expect(share).toHaveCount(0);

  // Save really saves.
  const save = page.getByTestId("save-to-folder");
  await page.getByRole("button", { name: "Save product" }).first().click();
  await expectSheet(save);
  await save.getByRole("button", { name: "Create new folder" }).click();
  const field = save.getByLabel("New folder name");
  await expect(field).toBeFocused();
  expect(await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  await field.fill("Phone picks");
  await save.getByRole("button", { name: "Add", exact: true }).click();
  await expect(save.getByRole("button", { name: /Phone picks/ })).toBeVisible();
  await save.getByRole("button", { name: "Save", exact: true }).click();
  await expect(save).toHaveCount(0);
  await expect(page.getByText("Find it any time in Saved Products.")).toBeVisible();
  await expect(page).toHaveURL(productUrl());

  // Every sheet took its history entry with it: one Back leaves the product.
  await page.goBack();
  await expect(page).toHaveURL(/\/profile$/);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("a laptop keeps the centred dialog; a touch tablet gets the sheet", async ({ browser }) => {
  test.setTimeout(150_000);
  for (const shape of ["desktop", "tablet"] as const) {
    const { ctx, page, errors } = await open(browser, shape);
    await gotoProduct(page);
    for (const [button, id] of [["Save product", "save-to-folder"], ["Share", "share-sheet"], ["Size chart", "size-chart"]] as const) {
      const trigger = page.getByRole("button", { name: button, exact: true }).first();
      const box = page.getByTestId(id);
      await trigger.click();
      if (shape === "desktop") await expectDialog(page, box);
      else await expectSheet(box);
      await shot(page, `${id}-${shape}`);
      await page.goBack();
      await expect(box).toHaveCount(0);
      await expect(page).toHaveURL(productUrl());
      await trigger.click();
      await expect(box).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(box).toHaveCount(0);
    }
    expect(errors).toEqual([]);
    await ctx.close();
  }
});

test("phone: over the video viewer, Share sits on top and Back closes only the sheet", async ({ browser }) => {
  test.setTimeout(120_000);
  const { ctx, page, errors } = await open(browser, "phone");
  await page.route(/rpc\/increment_video_view/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  await page.goto(`${BUYER_URL}/video-closeups?v=${video}`);
  const viewer = page.getByTestId("video-closeups-viewer");
  await expect(viewer.getByText(`PS ${tag} video`).first()).toBeVisible({ timeout: 30_000 });
  const sheet = page.getByTestId("share-sheet");
  const trigger = viewer.getByRole("button", { name: "Share", exact: true }).first();

  await trigger.click();
  await expectSheet(sheet);
  await expect.poll(() => sheet.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  })).toBe(true);
  await shot(page, "share-over-video-phone");
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(viewer).toBeVisible();

  await trigger.click();
  await expectSheet(sheet);
  await swipeDown(page, sheet.getByRole("heading"));
  await expect(sheet).toHaveCount(0);
  await expect(viewer).toBeVisible();
  await expectPageFree(page);
  // The viewer still answers.
  await viewer.getByRole("button", { name: "Unmute" }).or(viewer.getByRole("button", { name: "Mute" })).first().click();
  await expect(viewer).toBeVisible();
  expect(errors).toEqual([]);
  await ctx.close();
});

const fontSize = (l: Locator) => l.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

test("phone: the product page's other sheets, and one handing over to the next", async ({ browser }) => {
  test.setTimeout(150_000);
  const { ctx, page, errors } = await open(browser, "phone");
  const reviewer = await freshAccount(`psauthor${tag}`);
  sql(`insert into public.product_reviews (product_id, buyer_id, rating, body) values ('${product}', '${reviewer.id}', 4, 'PS ${tag} review');`);
  await gotoProduct(page);

  // Size chart.
  const chart = page.getByTestId("size-chart");
  const sizeButton = page.getByRole("button", { name: "Size chart" });
  await sizeButton.scrollIntoViewIfNeeded();
  const scrolled = await page.evaluate(() => window.scrollY);
  await sizeButton.click();
  await expectSheet(chart);
  await shot(page, "size-chart-phone");
  await swipeDown(page, chart.getByRole("heading"));
  await expect(chart).toHaveCount(0);
  // The page stays where it was.
  await expectPageFree(page);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrolled)).toBeLessThanOrEqual(2);

  // Chat, then Request Quotation: one sheet gives way to the other, and Back closes the second.
  await page.getByRole("button", { name: "Chat", exact: true }).first().click();
  const chooser = page.getByRole("dialog", { name: /contact this vendor/i });
  await expectSheet(chooser);
  await shot(page, "chat-options-phone");
  await chooser.getByRole("button", { name: /Request Quotation/ }).click();
  const quote = page.getByRole("dialog", { name: "Request a quotation" });
  await expectSheet(quote);
  await expect(chooser).toHaveCount(0);
  const qty = quote.getByLabel(/^Quantity for size/).first();
  expect(await fontSize(qty)).toBeGreaterThanOrEqual(16);
  await qty.fill("120");
  await expect(quote.getByRole("button", { name: "Send request" })).toBeEnabled();
  await shot(page, "quote-request-phone");
  await page.goBack();
  await expect(quote).toHaveCount(0);
  await expect(page).toHaveURL(productUrl());
  await expectPageFree(page);

  // Write a review (in the Reviews tab).
  await page.getByRole("button", { name: "reviews", exact: true }).click();
  await page.getByRole("button", { name: "Write a Review" }).first().click();
  const review = page.getByRole("dialog", { name: "Write a Review" });
  await expectSheet(review);
  await review.locator("textarea").fill("Soft fabric.");
  await shot(page, "write-review-phone");
  await page.goBack();
  await expect(review).toHaveCount(0);
  await expect(page).toHaveURL(productUrl());

  // Report someone else's review.
  await page.getByRole("button", { name: "Report", exact: true }).first().click();
  const report = page.getByRole("dialog", { name: "Report this review" });
  await expectSheet(report);
  await expect(report.getByLabel("Fake or not a real customer")).toBeVisible();
  await shot(page, "report-review-phone");
  await page.goBack();
  await expect(report).toHaveCount(0);
  await expect(page).toHaveURL(productUrl());
  await page.getByRole("button", { name: "Report", exact: true }).first().click();
  await expectSheet(report);
  await report.getByRole("button", { name: "Cancel" }).click();
  await expect(report).toHaveCount(0);

  await expectPageFree(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/profile$/);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("phone: My Saves, For You, Quick Quote and Delete account", async ({ browser }) => {
  test.setTimeout(180_000);
  const { buyer, ctx, page, errors } = await open(browser, "phone");
  sql(`insert into public.buyer_profiles (id, preferred_categories) values ('${buyer.id}', '{womens-clothing}')
       on conflict (id) do update set preferred_categories = excluded.preferred_categories;`);

  // My Saves: create a folder, then rename it from its menu (a menu handing over to a sheet).
  await page.goto(`${BUYER_URL}/saved`);
  await page.getByRole("button", { name: "New Folder" }).click();
  const create = page.getByRole("dialog", { name: "Create New Folder" });
  await expectSheet(create);
  const name = create.getByPlaceholder("Folder name");
  await expect(name).toBeFocused();
  expect(await fontSize(name)).toBeGreaterThanOrEqual(16);
  await name.fill(`Linen ${tag}`);
  await shot(page, "new-folder-phone");
  await create.getByRole("button", { name: "Create" }).click();
  await expect(create).toHaveCount(0);
  await expect(page.getByText(`Linen ${tag}`).first()).toBeVisible();
  await page.getByRole("button", { name: "Folder options" }).first().click();
  await page.getByRole("menuitem", { name: "Rename Folder" }).click();
  const rename = page.getByRole("dialog", { name: "Rename Folder" });
  await expectSheet(rename);
  await rename.getByPlaceholder("Folder name").fill(`Cotton ${tag}`);
  await rename.getByRole("button", { name: "Save" }).click();
  await expect(rename).toHaveCount(0);
  await expect(page.getByText(`Cotton ${tag}`).first()).toBeVisible();
  await expectPageFree(page);
  await page.getByRole("button", { name: "New Folder" }).click();
  await expectSheet(create);
  await page.goBack();
  await expect(create).toHaveCount(0);
  await expect(page).toHaveURL(/\/saved$/);

  // For You: the preferences sheet, with the reset confirmation over it.
  await page.goto(`${BUYER_URL}/home/for-you`);
  await page.getByRole("button", { name: "Edit Preferences" }).click({ timeout: 30_000 });
  const prefs = page.getByRole("dialog", { name: "Edit your preferences" });
  await expectSheet(prefs);
  await shot(page, "preferences-phone");
  // A long sheet scrolls under the finger, and a swipe down inside it scrolls back before it closes anything.
  const body = prefs.locator(":scope > div.overflow-y-auto");
  await drag(page, prefs.getByText("What are you looking to source?").locator("xpath=following-sibling::*[1]"), 0, -300);
  await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(40);
  await drag(page, prefs.getByRole("button", { name: /Kidswear|Others|Accessories|Packaging/ }).first(), 0, 150);
  await expectSheet(prefs);
  await prefs.getByRole("button", { name: "Reset", exact: true }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  await expectSheet(prefs);
  await page.goBack();
  await expect(prefs).toHaveCount(0);
  await expect(page).toHaveURL(/\/home\/for-you$/);
  await expectPageFree(page);

  // Quick Quote: the first field has focus; Back closes it.
  await page.goto(`${BUYER_URL}/requirement/post-requirement`);
  await page.getByRole("button", { name: /Quick Quote/ }).first().click();
  const quick = page.getByRole("dialog", { name: "Quick Quote" });
  await expectSheet(quick);
  const first = quick.getByPlaceholder("e.g., Cotton T-Shirt, Leather Wallet");
  await expect(first).toBeFocused();
  expect(await fontSize(first)).toBeGreaterThanOrEqual(16);
  await shot(page, "quick-quote-phone");
  await page.goBack();
  await expect(quick).toHaveCount(0);
  await expect(page).toHaveURL(/\/requirement\/post-requirement$/);

  // Delete my account.
  await page.goto(`${BUYER_URL}/profile/help`);
  await page.getByRole("button", { name: "Delete my account" }).click();
  const del = page.getByRole("dialog", { name: "Delete your account?" });
  await expectSheet(del);
  await shot(page, "delete-account-phone");
  await del.getByRole("button", { name: "Keep my account" }).click();
  await expect(del).toHaveCount(0);
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expectSheet(del);
  await swipeDown(page, del.getByRole("heading"));
  await expect(del).toHaveCount(0);
  await expect(page).toHaveURL(/\/profile\/help$/);
  await expectPageFree(page);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("a laptop: the former custom sheets are centred dialogs", async ({ browser }) => {
  test.setTimeout(120_000);
  const { ctx, page, errors } = await open(browser, "desktop");
  await gotoProduct(page);
  await page.getByRole("button", { name: "Chat", exact: true }).first().click();
  const chooser = page.getByRole("dialog", { name: /contact this vendor/i });
  await expectDialog(page, chooser);
  await shot(page, "chat-options-desktop");
  await chooser.getByRole("button", { name: /Request Quotation/ }).click();
  const quote = page.getByRole("dialog", { name: "Request a quotation" });
  await expectDialog(page, quote);
  await shot(page, "quote-request-desktop");
  await page.keyboard.press("Escape");
  await expect(quote).toHaveCount(0);
  await page.getByRole("button", { name: "reviews", exact: true }).click();
  await page.getByRole("button", { name: "Write a Review" }).first().click();
  const review = page.getByRole("dialog", { name: "Write a Review" });
  await expectDialog(page, review);
  await shot(page, "write-review-desktop");
  await page.goBack();
  await expect(review).toHaveCount(0);

  await page.goto(`${BUYER_URL}/requirement/post-requirement`);
  await page.getByRole("button", { name: /Quick Quote/ }).first().click();
  const quick = page.getByRole("dialog", { name: "Quick Quote" });
  await expectDialog(page, quick);
  await expect(quick.getByPlaceholder("e.g., Cotton T-Shirt, Leather Wallet")).toBeFocused();
  await shot(page, "quick-quote-desktop");
  await page.keyboard.press("Escape");
  await expect(quick).toHaveCount(0);
  await expect(page).toHaveURL(/\/requirement\/post-requirement$/);
  expect(errors).toEqual([]);
  await ctx.close();
});

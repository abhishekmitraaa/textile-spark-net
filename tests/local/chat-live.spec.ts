/**
 * A chat thread (2026-12-04, todo "Date the chat thread's day labels" and "Show a block to the other person straight
 * away"). Local stack only (stack.ts refuses anything else).
 *   - each day's messages sit under their own label (a date, "Yesterday", "Today", India time), never one "Today" pill
 *     over weeks-old messages
 *   - the other person's composer locks the moment they are blocked, and unlocks when the block is lifted, without a
 *     reload or a refused send
 */
import { expect, test } from "@playwright/test";
import { BUYER_URL, allowFeature, contextWithSession, disallowFeature, freshAccount, sql, watchErrors } from "./stack";

const tag = Date.now().toString(36);
const made: string[] = [];
const hubAllowed: string[] = [];

test.afterEach(() => {
  while (hubAllowed.length) disallowFeature("live_updates_hub", hubAllowed.pop()!);
  while (made.length) {
    const id = made.pop() as string;
    sql(`delete from public.chat_blocks where blocker_id = '${id}' or blocked_id = '${id}';
         delete from public.messages where conversation_id in (select id from public.conversations where user_a = '${id}' or user_b = '${id}');
         delete from public.conversations where user_a = '${id}' or user_b = '${id}';`);
  }
});

async function pair(prefix: string) {
  const buyer = await freshAccount(`${prefix}b${tag}`);
  const seller = await freshAccount(`${prefix}s${tag}`, { seller: true });
  made.push(buyer.id, seller.id);
  const conv = sql(`insert into public.conversations (user_a, user_b)
                    values (least('${buyer.id}'::uuid, '${seller.id}'::uuid), greatest('${buyer.id}'::uuid, '${seller.id}'::uuid))
                    returning id`).split("\n")[0];
  return { buyer, seller, conv };
}

/** The day label the page should show for a moment, worked out the same way: India time, English. */
function expectedDate(d: Date): string {
  const sameYear = d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 4)
    === new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 4);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }),
  }).format(d);
}

test("each day's messages sit under their own label, on India time", async ({ browser }) => {
  const { buyer, seller, conv } = await pair("cd");
  // Nine days ago, yesterday and now, India time (noon, so no time zone puts them on another day).
  const istNoon = (daysAgo: number) =>
    `((now() at time zone 'Asia/Kolkata')::date - ${daysAgo} + time '12:00') at time zone 'Asia/Kolkata'`;
  sql(`insert into public.messages (conversation_id, sender_id, body, created_at) values
         ('${conv}', '${seller.id}', 'CD ${tag} old', ${istNoon(9)}),
         ('${conv}', '${buyer.id}', 'CD ${tag} yesterday', ${istNoon(1)}),
         ('${conv}', '${seller.id}', 'CD ${tag} today', now());`);
  const nineDaysAgo = new Date(Number(sql(`select extract(epoch from ${istNoon(9)})::bigint`).trim()) * 1000);

  const ctx = await contextWithSession(browser, buyer.session, { width: 390, height: 844 }, true);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/chats/${seller.id}`);
  await expect(page.getByText(`CD ${tag} today`)).toBeVisible();

  const labels = page.getByTestId("chat-day");
  await expect(labels).toHaveText([expectedDate(nineDaysAgo), "Yesterday", "Today"]);
  // Each label comes straight before its first message.
  for (const [label, body] of [[0, "old"], [1, "yesterday"], [2, "today"]] as const) {
    const next = labels.nth(label).locator("xpath=following::p[1]");
    await expect(next).toHaveText(`CD ${tag} ${body}`);
  }
  expect(errors).toEqual([]);
  await ctx.close();
});

test("the other person's composer locks the moment they are blocked, and unlocks when it's lifted", async ({ browser }) => {
  test.setTimeout(90_000);
  const { buyer, seller, conv } = await pair("cb");
  allowFeature("live_updates_hub", buyer.id);
  hubAllowed.push(buyer.id);
  sql(`insert into public.messages (conversation_id, sender_id, body) values ('${conv}', '${seller.id}', 'CB ${tag} hi');`);

  const ctx = await contextWithSession(browser, buyer.session, { width: 390, height: 844 }, true);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/chats/${seller.id}`);
  await expect(page.getByText(`CB ${tag} hi`)).toBeVisible();
  const box = page.getByPlaceholder("Message", { exact: true });
  await expect(box).toBeEnabled();
  await page.waitForTimeout(2_000); // the hub has joined

  // The seller blocks the buyer (what chat_set_block writes), with the buyer's page left alone.
  sql(`insert into public.chat_blocks (blocker_id, blocked_id) values ('${seller.id}', '${buyer.id}')
       on conflict (blocker_id, blocked_id) do update set unblocked_at = null, created_at = now();`);
  await expect(page.getByPlaceholder("Messages are blocked in this chat")).toBeDisabled({ timeout: 15_000 });

  sql(`update public.chat_blocks set unblocked_at = now() where blocker_id = '${seller.id}' and blocked_id = '${buyer.id}';`);
  await expect(box).toBeEnabled({ timeout: 15_000 });
  expect(errors).toEqual([]);
  await ctx.close();
});

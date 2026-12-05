/**
 * GST on ad purchases, and their documents (2026-12-06; documentation/ad-gst-invoices-plan-2026-12-06.md; migration
 * 20261206100000). Local stack only (stack.ts refuses anything else).
 *   - a paid ad order gets a document in the same transaction: CGST + SGST for a Haryana seller, IGST for another
 *     state, numbered in the plans' series with Cosora's prefix;
 *   - Razorpay test mode gets a test document; an order priced before GST on ads gets none;
 *   - a live payment with no billing details gets a receipt and a billing incident;
 *   - a processed refund issues a credit note in the document's proportion;
 *   - a seller reads their own documents only;
 *   - the receipt page shows the tax invoice.
 */
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { ADMIN_URL, BUYER_URL, contextWithSession, freshAccount, service, signedInContext, sql, stack, watchErrors } from "./stack";

const tag = Date.now().toString(36);
const sellers: string[] = [];
let entityBefore = "";

test.beforeAll(() => {
  // Keep whatever billing details the local database had, and set known ones for these tests.
  entityBefore = sql(`select coalesce((select to_jsonb(b)::text from admin.billing_entity b), '')`);
  sql(`insert into admin.billing_entity (id, legal_name, trade_name, address_line1, address_line2, city, state_code,
         postal_code, gstin, pan, sac_code, ad_sac_code, invoice_prefix, email, phone)
       values (true, 'Fearce Textiles Private Limited', 'Cosora', 'Innov8 Orchid Center 3rd floor, Orchid Center',
         'Golf Course Road, SEC-53', 'Gurugram', 'HR', '122022', '06AAFCF7943P1ZZ', 'AAFCF7943P', null, null, 'CSR',
         'teamcosora@gmail.com', '+917904840367')
       on conflict (id) do update set invoice_prefix = 'CSR', state_code = 'HR', gstin = excluded.gstin, pan = excluded.pan;`);
});

test.afterAll(() => {
  for (const id of sellers) {
    sql(`delete from public.ad_credit_notes where vendor_id = '${id}';
         delete from public.ad_invoices where vendor_id = '${id}';
         delete from public.advertisements where vendor_id = '${id}';
         delete from public.ad_orders where vendor_id = '${id}';
         delete from admin.billing_incidents where vendor_id = '${id}';`);
  }
  sql(entityBefore
    ? `delete from admin.billing_entity; insert into admin.billing_entity select * from jsonb_populate_record(null::admin.billing_entity, '${entityBefore.replace(/'/g, "''")}'::jsonb);`
    : `delete from admin.billing_entity;`);
});

async function seller(prefix: string, state: { code: string; name: string }) {
  const who = await freshAccount(`${prefix}${tag}`, { seller: true });
  sellers.push(who.id);
  sql(`update public.vendor_profiles set state_code = '${state.code}', state = '${state.name}', country_code = 'IN',
         address_line = '12 Mill Road', area = 'Ring Road', postal_code = '395002' where id = '${who.id}';`);
  return who;
}

/** An ad order as razorpay-create-order stores it: ₹100 + ₹18 GST unless told otherwise. */
function order(vendor: string, id: string, opts: { mode?: string; taxable?: number | null; gst?: number } = {}) {
  const taxable = opts.taxable === undefined ? 10_000 : opts.taxable;
  const gst = opts.gst ?? 1_800;
  const amount = taxable === null ? 10_000 : taxable + gst;
  sql(`insert into public.ad_orders (order_id, vendor_id, spec, amount, status, payment_mode, taxable_paise, gst_paise)
       values ('${id}', '${vendor}', '{"placementIds":["trustedSeal"],"days":30,"items":[],"campaignLabel":"GST test"}'::jsonb,
               ${amount}, 'created', '${opts.mode ?? "live"}', ${taxable === null ? "null" : taxable}, ${taxable === null ? "null" : gst});`);
}

async function fulfil(vendor: string, id: string) {
  const { data, error } = await service().rpc("ad_order_fulfil", {
    p_order_id: id,
    p_rows: [{ vendor_id: vendor, product_id: null, title: "Trusted Seal", placement: "trustedSeal", status: "active",
               starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + 30 * 864e5).toISOString() }],
  });
  if (error) throw new Error(error.message);
  return data as { claimed: boolean; invoice_id: string | null; invoice_number: string | null };
}

const lastNo = (series: string) =>
  Number(sql(`select coalesce((select last_no from admin.document_series where series = '${series}' and fy = admin.financial_year(now())), 0)`));
const invoice = (id: string) =>
  JSON.parse(sql(`select coalesce((select to_jsonb(i)::text from public.ad_invoices i where order_id = '${id}'), 'null')`));

test("a paid ad order gets its document: CGST + SGST in Haryana, IGST elsewhere, in the plans' series", async () => {
  const hr = await seller("gsthr", { code: "HR", name: "Haryana" });
  const mh = await seller("gstmh", { code: "MH", name: "Maharashtra" });
  const before = lastNo("tax_invoice");

  order(hr.id, `order_gst_hr_${tag}`);
  const a = await fulfil(hr.id, `order_gst_hr_${tag}`);
  const fy = sql(`select admin.financial_year(now())`);
  expect(a.claimed).toBe(true);
  expect(a.invoice_number).toBe(`CSR/${fy}/${String(before + 1).padStart(6, "0")}`);
  const hrInv = invoice(`order_gst_hr_${tag}`);
  expect(hrInv).toMatchObject({
    document_type: "tax_invoice", supply_type: "intra", place_of_supply: "HR", taxable_paise: 10_000,
    cgst_paise: 900, sgst_paise: 900, igst_paise: 0, total_paise: 11_800, gross_paise: 10_000,
  });
  expect(hrInv.supplier.gstin).toBe("06AAFCF7943P1ZZ");
  expect(hrInv.recipient.name).toBe(`gsthr${tag} Textiles`);
  expect(hrInv.lines.placements).toEqual(["trustedSeal"]);

  order(mh.id, `order_gst_mh_${tag}`);
  const b = await fulfil(mh.id, `order_gst_mh_${tag}`);
  expect(b.invoice_number).toBe(`CSR/${fy}/${String(before + 2).padStart(6, "0")}`);
  expect(invoice(`order_gst_mh_${tag}`)).toMatchObject({
    document_type: "tax_invoice", supply_type: "inter", place_of_supply: "MH", cgst_paise: 0, sgst_paise: 0, igst_paise: 1_800,
  });
  // The plans number from the same series: the next plan invoice would be before + 3.
  expect(lastNo("tax_invoice")).toBe(before + 2);
});

test("test mode gets a test document; an order priced before GST gets none", async () => {
  const hr = await seller("gsttm", { code: "HR", name: "Haryana" });
  order(hr.id, `order_gst_tm_${tag}`, { mode: "test" });
  const t = await fulfil(hr.id, `order_gst_tm_${tag}`);
  expect(t.invoice_number).toMatch(/^TST\/\d{4}\/\d{6}$/);
  expect(invoice(`order_gst_tm_${tag}`).document_type).toBe("test");

  order(hr.id, `order_gst_old_${tag}`, { taxable: null });
  const o = await fulfil(hr.id, `order_gst_old_${tag}`);
  expect(o.claimed).toBe(true);
  expect(o.invoice_id).toBeNull();
  expect(invoice(`order_gst_old_${tag}`)).toBeNull();
});

test("a processed refund issues a credit note in the document's proportion, once", async () => {
  const hr = await seller("gstrf", { code: "HR", name: "Haryana" });
  order(hr.id, `order_gst_rf_${tag}`);
  await fulfil(hr.id, `order_gst_rf_${tag}`);
  for (let i = 0; i < 2; i++) {
    const { error } = await service().rpc("ad_order_refund_record", {
      p_order_id: `order_gst_rf_${tag}`, p_status: "processed", p_payment_ref: "pay_gst", p_refund_ref: "rfnd_gst", p_amount_paise: 5_900,
    });
    expect(error).toBeNull();
  }
  const notes = JSON.parse(sql(`select coalesce(json_agg(n), '[]')::text from public.ad_credit_notes n
                                 where vendor_id = '${hr.id}'`));
  expect(notes).toHaveLength(1);
  expect(notes[0]).toMatchObject({ total_paise: 5_900, taxable_paise: 5_000, cgst_paise: 450, sgst_paise: 450, igst_paise: 0,
                                   razorpay_refund_id: "rfnd_gst" });
  expect(notes[0].credit_note_number).toMatch(/^CN\/\d{4}\/\d{6}$/);
});

test("a live payment with no billing details gets a receipt and a billing incident", async () => {
  const hr = await seller("gstnb", { code: "HR", name: "Haryana" });
  const saved = sql(`select to_jsonb(b)::text from admin.billing_entity b`);
  sql(`delete from admin.billing_entity;`);
  try {
    order(hr.id, `order_gst_nb_${tag}`);
    const r = await fulfil(hr.id, `order_gst_nb_${tag}`);
    expect(r.invoice_number).toMatch(/^RCT\/\d{4}\/\d{6}$/);
    expect(invoice(`order_gst_nb_${tag}`)).toMatchObject({ document_type: "receipt", supplier: null });
    expect(sql(`select count(*) from admin.billing_incidents where vendor_id = '${hr.id}' and kind = 'invoice_incomplete'`)).toBe("1");
  } finally {
    sql(`insert into admin.billing_entity select * from jsonb_populate_record(null::admin.billing_entity, '${saved.replace(/'/g, "''")}'::jsonb);`);
  }
});

test("a seller reads their own documents only; nobody writes one", async () => {
  const a = await seller("gstra", { code: "HR", name: "Haryana" });
  const b = await seller("gstrb", { code: "GJ", name: "Gujarat" });
  order(a.id, `order_gst_ra_${tag}`);
  order(b.id, `order_gst_rb_${tag}`);
  await fulfil(a.id, `order_gst_ra_${tag}`);
  await fulfil(b.id, `order_gst_rb_${tag}`);
  const s = stack();
  const asA = createClient(s.API, s.ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${a.session.access_token}` } } });
  const { data } = await asA.from("ad_invoices").select("order_id");
  expect((data ?? []).map((r) => r.order_id)).toEqual([`order_gst_ra_${tag}`]);
  const del = await asA.from("ad_invoices").delete().eq("order_id", `order_gst_ra_${tag}`).select("id");
  expect(del.data ?? []).toHaveLength(0);
  expect(invoice(`order_gst_ra_${tag}`)).not.toBeNull();
  const anon = createClient(s.API, s.ANON, { auth: { persistSession: false } });
  expect((await anon.from("ad_invoices").select("id")).data ?? []).toHaveLength(0);
});

test("the receipt page shows the tax invoice: number, supplier, GST split, total", async ({ browser }) => {
  const hr = await seller("gstui", { code: "HR", name: "Haryana" });
  order(hr.id, `order_gst_ui_${tag}`);
  const r = await fulfil(hr.id, `order_gst_ui_${tag}`);
  const ctx = await contextWithSession(browser, hr.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/my-payments/receipt/order_gst_ui_${tag}`);
  await expect(page.getByRole("heading", { name: "TAX INVOICE" })).toBeVisible();
  await expect(page.getByText(r.invoice_number as string)).toBeVisible();
  await expect(page.getByText("Fearce Textiles Private Limited", { exact: true })).toBeVisible();
  await expect(page.getByText("GSTIN: 06AAFCF7943P1ZZ")).toBeVisible();
  await expect(page.getByTestId("gst-cgst")).toContainText("₹9.00");
  await expect(page.getByTestId("gst-sgst")).toContainText("₹9.00");
  await expect(page.getByTestId("invoice-total")).toContainText("₹118.00");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("Billing details take the advertising SAC, and the next ad document carries it", async ({ browser }) => {
  const ctx = await signedInContext(browser, "admin", { width: 1440, height: 1000 });
  const page = await ctx.newPage();
  await page.goto(`${ADMIN_URL}/billing-details`);
  await expect(page.getByRole("heading", { name: "Billing details" })).toBeVisible();
  await expect(page.getByLabel("Invoice number prefix")).toHaveValue("CSR");
  await page.getByLabel("SAC code (advertising)").fill("12345");
  await page.getByLabel("Reason").fill(`ad GST spec ${tag}`);
  await page.getByRole("button", { name: "Save billing details" }).click();
  await expect(page.getByText("A SAC code is 6 digits.")).toBeVisible();
  await page.getByLabel("SAC code (advertising)").fill("998366");
  await page.getByRole("button", { name: "Save billing details" }).click();
  await expect(page.getByText("Billing details saved.")).toBeVisible();
  expect(sql(`select coalesce(ad_sac_code, '-') || '|' || coalesce(sac_code, '-') from admin.billing_entity`)).toBe("998366|-");
  await ctx.close();

  const hr = await seller("gstsac", { code: "HR", name: "Haryana" });
  order(hr.id, `order_gst_sac_${tag}`);
  await fulfil(hr.id, `order_gst_sac_${tag}`);
  expect(invoice(`order_gst_sac_${tag}`).sac_code).toBe("998366");
});

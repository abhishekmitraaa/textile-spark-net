/**
 * The registration's documents step can be skipped (Mitra, 2026-12-08), on the local stack.
 *
 * India: the seller is registered at once with no identity documents, Seller Home says how many are missing and links
 * to /kyc, and adding one there brings the count down. Overseas: the registration waits for approval, which the
 * database refuses until the business registration and the owner's ID are on file (documents_missing).
 * Migration 20261208171205_registration_documents_skippable.sql. A skipped submit that still carries a document is
 * refused (invalid_registration): checked against the function itself, and by scripts/registration-validation-check.mjs.
 */
import { expect, test } from "@playwright/test";
import { BUYER_URL, allowFeature, contextWithSession, disallowFeature, freshAccount, sql, watchErrors } from "./stack";
import { png, register } from "./registrationForm";

test("India: skipping the documents registers the seller, and Seller Home asks for them", async ({ browser }) => {
  test.setTimeout(180_000);
  const who = await freshAccount("rs-india");
  const ctx = await contextWithSession(browser, who.session);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/onboarding`);
  await register(page, { skipDocuments: true });
  await expect(page.getByText("Welcome to Cosora")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Upload your business documents from KYC/)).toBeVisible();
  expect(sql(`select onboarding_complete || '|' || coalesce(pan, 'null') from public.vendor_profiles where id = '${who.id}';`)).toBe("true|null");
  expect(sql(`select count(*) from public.vendor_documents where vendor_id = '${who.id}';`)).toBe("0");
  expect(sql(`select result ->> 'documents_skipped' from public.vendor_registrations where vendor_id = '${who.id}';`)).toBe("true");
  // Nothing identity-related was uploaded either.
  expect(sql(`select count(*) from storage.objects where bucket_id = 'business-docs' and name like '${who.id}/kyc/%';`)).toBe("0");

  await page.getByRole("button", { name: /Go to Seller Home/ }).click();
  const alert = page.getByTestId("documents-missing");
  await expect(alert).toBeVisible({ timeout: 20_000 });
  await expect(alert).toContainText("3 business documents are missing");
  await expect(alert.getByRole("link", { name: "Upload documents" })).toHaveAttribute("href", "/kyc");

  // Adding the masked Aadhaar on /kyc brings the count down.
  await alert.getByRole("link", { name: "Upload documents" }).click();
  const row = (label: string) => page.locator("div.border-b", { has: page.getByText(label, { exact: true }) }).first();
  await row("Aadhaar (masked)").getByRole("button", { name: "Add" }).click();
  await page.getByLabel("Aadhaar (masked) file").setInputFiles(png("aadhaar.png"));
  await page.getByText("I agree to share my masked Aadhaar with Cosora").click();
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Aadhaar (masked) sent for review")).toBeVisible();
  await page.goto(`${BUYER_URL}/seller-home`);
  await expect(page.getByTestId("documents-missing")).toContainText("2 business documents are missing", { timeout: 20_000 });
  expect(errors).toEqual([]);
  await ctx.close();
});

test("overseas: skipping waits for approval, and /kyc takes the owner's ID", async ({ browser }) => {
  test.setTimeout(180_000);
  const who = await freshAccount("rs-os");
  allowFeature("overseas_seller_registration", who.id);
  try {
    const ctx = await contextWithSession(browser, who.session);
    const page = await ctx.newPage();
    await page.goto(`${BUYER_URL}/onboarding`);
    await register(page, { overseas: true, skipDocuments: true });
    await expect(page.getByRole("heading", { name: /waiting for Cosora's approval/i })).toBeVisible({ timeout: 30_000 });
    expect(sql(`select status from public.vendor_registrations where vendor_id = '${who.id}';`)).toBe("pending_review");
    expect(sql(`select count(*) from public.vendor_documents where vendor_id = '${who.id}';`)).toBe("0");

    await page.goto(`${BUYER_URL}/seller-home`);
    const alert = page.getByTestId("documents-missing");
    await expect(alert).toContainText("2 business documents are missing", { timeout: 20_000 });
    await expect(alert).toContainText("Cosora approves your registration once you've uploaded them");

    await page.goto(`${BUYER_URL}/kyc`);
    const row = (label: string) => page.locator("div.border-b", { has: page.getByText(label, { exact: true }) }).first();
    await row("Owner's passport or national ID").getByRole("button", { name: "Add" }).click();
    await page.getByRole("combobox", { name: "Kind of ID" }).click();
    await page.getByRole("option", { name: "Passport" }).click();
    await page.getByLabel("Owner's passport or national ID file").setInputFiles(png("passport.png"));
    await page.getByRole("button", { name: "Send for review" }).click();
    await expect(page.getByText("Owner's passport or national ID sent for review")).toBeVisible();
    expect(sql(`select detail ->> 'kind' || '|' || (detail ->> 'country') from public.vendor_documents where vendor_id = '${who.id}' and doc_type = 'owner_id';`))
      .toBe("passport|AE");
    await ctx.close();
  } finally {
    disallowFeature("overseas_seller_registration", who.id);
  }
});

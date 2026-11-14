import { expect, test } from "@playwright/test";

const PASSWORD = "e2e-password-123";
const SYMBOL = "آزمون";

test("login → create order → fill → close → see it in Performance", async ({ page, request }) => {
  // Protected pages redirect to login
  await page.goto("/performance");
  await expect(page).toHaveURL(/\/login/);

  await page.getByLabel("رمز عبور").fill("wrong-password");
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page.getByText("رمز عبور اشتباه است.")).toBeVisible();

  await page.getByLabel("رمز عبور").fill(PASSWORD);
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/\/performance/);
  await expect(page.getByTestId("verdict")).toBeVisible();
  const before = await page.getByText("تعداد معاملات").locator("..").locator("..").innerText();

  // Create an order (Persian digits on purpose)
  await page.goto("/orders/new");
  await page.getByLabel("نماد").fill(SYMBOL);
  await page.getByLabel("تعداد سهم").fill("۱۰۰۰");
  await page.getByLabel("قیمت (ریال)").fill("۱۰٬۰۰۰");
  await page.getByLabel("حد ضرر (ریال)").fill("9700");
  await page.getByLabel("حد سود (ریال)").fill("11000");
  await expect(page.getByText("PASS")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "ثبت سفارش", exact: true }).click();

  // Redirected to the orders list with the drawer open
  await expect(page).toHaveURL(/\/orders\?open=\d+/);
  const drawer = page.getByRole("dialog");
  await expect(drawer).toContainText(`خرید ${SYMBOL}`);

  // Fill
  await drawer.getByRole("button", { name: "ثبت اجرا" }).click();
  const fillDialog = page.getByRole("dialog", { name: "ثبت اجرا" });
  await fillDialog.getByRole("button", { name: "ثبت اجرا" }).click();
  await expect(drawer.getByText("اجراشده", { exact: true })).toBeVisible();

  // Close at target
  await drawer.getByTestId("close-trade").click();
  const closeDialog = page.getByRole("dialog", { name: "بستن معامله" });
  await closeDialog.getByRole("button", { name: /حد سود/ }).click();
  await closeDialog.getByRole("button", { name: "بستن معامله" }).click();
  await expect(drawer.getByText("معاملات بسته‌شده از این سفارش")).toBeVisible();

  // Performance shows one more trade and the symbol
  await page.goto("/performance");
  const after = await page.getByText("تعداد معاملات").locator("..").locator("..").innerText();
  expect(after).not.toEqual(before);
  await expect(page.locator("svg").getByText(SYMBOL).first()).toBeVisible();

  // The trade also lands in the journal list
  await page.goto("/journal");
  await expect(page.getByText(SYMBOL).first()).toBeVisible();

  // Ingest API: rejects without a token, idempotent with one
  const unauth = await request.post("/api/ingest", { data: { mode: "paper" } });
  expect(unauth.status()).toBe(401);
  const payload = { mode: "paper", trades: [{ symbol: "فولاد", qty: 1000, buy: 5000, sell: 5300, opened: "2026-01-10T06:00:00Z", closed: "2026-01-12T07:00:00Z", reason: "target", stop: 4850 }] };
  const headers = { authorization: "Bearer e2e-ingest-token" };
  const first = await (await request.post("/api/ingest", { data: payload, headers })).json();
  const second = await (await request.post("/api/ingest", { data: payload, headers })).json();
  expect(first.result.trades.inserted).toBe(1);
  expect(second.result.trades).toMatchObject({ inserted: 0, updated: 0, skipped: 1 });
});

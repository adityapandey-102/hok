import { expect, test, type Browser, type Page } from "@playwright/test";
import { newPortalToken, openPortalEvent } from "./portalHelpers";

const PASSWORD = process.env.E2E_PASSWORD ?? "Hok@2026";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle"); // submitted before hydration, the form does nothing
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app$/, { timeout: 30_000 });
}

async function signedIn(browser: Browser, email: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, email);
  return { ctx, page };
}

/** Admin: a two-stage event template (no approvals), so an event can reach its last stage in one move. */
async function createTemplate(admin: Page, name: string) {
  await admin.goto("/app/templates");
  await admin.waitForLoadState("networkidle");
  await admin.getByRole("button", { name: "New template" }).click();
  await admin.locator("#tpl-name").fill(name);
  await admin.getByLabel("Stage 1 name").fill("Plan");
  await admin.getByLabel("Stage 2 name").fill("Posted");
  await admin.getByRole("button", { name: "Create template" }).click();
  await admin.getByLabel("Search templates").fill(name);
  await expect(admin.getByRole("list", { name: `${name} stages` }).getByRole("listitem")).toHaveCount(2, { timeout: 15_000 });
}

async function deactivateTemplate(admin: Page, name: string) {
  await admin.goto("/app/templates");
  await admin.waitForLoadState("networkidle");
  await admin.getByLabel("Search templates").fill(name);
  await admin.locator("li", { hasText: name }).getByRole("button", { name: "Deactivate" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(admin.getByText("Template deactivated.")).toBeVisible({ timeout: 15_000 });
}

/** Rohan (SMM, creator) makes an event for Chai Point Cafe; optional caption and description. Returns the event page URL. */
async function createEvent(page: Page, title: string, template: string, text: { caption?: string; description?: string } = {}) {
  await page.goto("/app/clients");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Search clients").fill("Chai Point Cafe");
  await page.getByRole("link", { name: /Chai Point Cafe/ }).first().click();
  await page.getByRole("tab", { name: "events" }).click();
  await page.getByRole("link", { name: "New event" }).click();
  await page.locator("#ev-title").fill(title);
  await page.locator("#ev-template").fill(template);
  await page.locator('[role="listbox"] [role="option"]').filter({ hasText: template }).first().click();
  await page.locator("#ev-start").fill("2026-12-01T10:00");
  await page.locator("#ev-end").fill("2026-12-01T11:00");
  if (text.description) await page.locator("#ev-description").fill(text.description);
  if (text.caption) await page.locator("#ev-caption").fill(text.caption);
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible({ timeout: 30_000 });
  return page.url();
}

/** On the event page: Delete event, confirm, and land on the client's Events tab. */
async function deleteEvent(page: Page) {
  await page.getByRole("button", { name: "Delete event" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Delete this event permanently?" })).toBeVisible();
  await expect(dialog).toContainText("This can't be undone.");
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByText("Event deleted")).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/app\/clients\/[^/]+\?tab=events/, { timeout: 15_000 });
}

test.describe.serial("round 6: delete an event, completed vs cancelled, caption and description", () => {
  test.setTimeout(200_000);
  const stamp = Date.now();
  const template = `R6 template ${stamp}`;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const admin = await signedIn(browser, "admin@hok.test");
    await createTemplate(admin.page, template);
    await admin.ctx.close();
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const admin = await signedIn(browser, "admin@hok.test");
    await deactivateTemplate(admin.page, template);
    await admin.ctx.close();
  });

  test("the creator deletes their event; another manager on the team has no Delete button; the URL is gone", async ({ browser }) => {
    const title = `E2E delete ${stamp}`;
    const rohan = await signedIn(browser, "rohan.smm@hok.test");
    const eventUrl = await createEvent(rohan.page, title, template);

    // Kiran (Project Manager, on Chai Point's team) sees the event but cannot delete it.
    const kiran = await signedIn(browser, "kiran.pm@hok.test");
    await kiran.page.goto(eventUrl);
    await expect(kiran.page.getByRole("heading", { name: title })).toBeVisible({ timeout: 30_000 });
    await expect(kiran.page.getByRole("button", { name: "Edit or reschedule" })).toBeVisible();
    await expect(kiran.page.getByRole("button", { name: "Delete event" })).toHaveCount(0);
    await kiran.ctx.close();

    // The creator deletes it: the dialog explains, then the Events tab no longer lists it.
    await rohan.page.goto(eventUrl);
    await expect(rohan.page.getByRole("heading", { name: title })).toBeVisible({ timeout: 30_000 });
    await deleteEvent(rohan.page);
    await rohan.page.getByLabel("Search events").fill(title);
    await expect(rohan.page.getByText("No events match these filters.")).toBeVisible({ timeout: 15_000 });
    const gone = await rohan.page.goto(eventUrl);
    expect(gone?.status()).toBe(404);
    await rohan.ctx.close();
  });

  test("in the portal the caption always shows and the description only once the switch is on", async ({ browser }) => {
    const title = `E2E caption ${stamp}`;
    const caption = `Fresh chai, fresh start ${stamp}`;
    const description = `Secret shoot notes ${stamp}`;
    const rohan = await signedIn(browser, "rohan.smm@hok.test");
    const page = rohan.page;
    const eventUrl = await createEvent(page, title, template, { caption, description });
    // The event page tags them: the caption is visible to the client, the description internal.
    await expect(page.getByText(caption)).toBeVisible();
    await expect(page.getByText("Visible to client", { exact: true })).toBeVisible();
    await expect(page.getByText("Internal", { exact: true })).toBeVisible();

    const token = await newPortalToken(page);
    const clientCtx = await browser.newContext();
    const portal = await clientCtx.newPage();
    await openPortalEvent(portal, token, title);
    const sheet = portal.getByRole("dialog");
    await expect(sheet.getByTestId("portal-caption")).toContainText(caption);
    await expect(sheet.getByRole("button", { name: "Copy" })).toBeVisible();
    await expect(sheet.getByText(description)).toHaveCount(0);

    // Turn the switch on: the client now reads the description under "About this event".
    await page.goto(eventUrl);
    await page.getByRole("button", { name: "Edit or reschedule" }).click();
    await page.getByRole("switch", { name: "Show the description to the client" }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Event saved.")).toBeVisible({ timeout: 15_000 });
    await openPortalEvent(portal, token, title);
    await expect(portal.getByRole("dialog").getByRole("heading", { name: "About this event" })).toBeVisible({ timeout: 15_000 });
    await expect(portal.getByRole("dialog").getByTestId("portal-description")).toContainText(description);
    await clientCtx.close();

    await page.goto(eventUrl);
    await deleteEvent(page);
    await rohan.ctx.close();
  });

  test("a completed event is a green Completed pill with no strike-through; a cancelled one is struck with Cancelled", async ({ browser }) => {
    const done = `E2E completed ${stamp}`;
    const cancelled = `E2E cancelled ${stamp}`;
    const rohan = await signedIn(browser, "rohan.smm@hok.test");
    const page = rohan.page;

    const doneUrl = await createEvent(page, done, template);
    await page.locator("#mv-stage").selectOption({ label: "2. Posted" });
    await page.getByRole("button", { name: "Move stage" }).click();
    await expect(page.getByText("Stage 2 of 2")).toBeVisible({ timeout: 15_000 });

    const cancelledUrl = await createEvent(page, cancelled, template);
    await page.getByRole("button", { name: "Cancel event" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel event" }).click();
    await expect(page.getByText("Event cancelled.")).toBeVisible({ timeout: 15_000 });

    // The client's Events tab: the two rows read differently.
    await page.goto(cancelledUrl);
    await page.getByRole("link", { name: "Chai Point Cafe" }).first().click();
    await page.getByRole("tab", { name: "events" }).click();
    await page.getByLabel("Search events").fill(String(stamp));
    const doneRow = page.locator("li", { hasText: done });
    const cancelledRow = page.locator("li", { hasText: cancelled });
    await expect(doneRow.getByText("Completed", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(doneRow.getByText(done, { exact: true })).not.toHaveCSS("text-decoration-line", "line-through");
    await expect(cancelledRow.getByText("Cancelled", { exact: true })).toBeVisible();
    await expect(cancelledRow.getByText(cancelled, { exact: true })).toHaveCSS("text-decoration-line", "line-through");

    // Clean up through the UI.
    for (const url of [doneUrl, cancelledUrl]) {
      await page.goto(url);
      await deleteEvent(page);
    }
    await rohan.ctx.close();
  });
});

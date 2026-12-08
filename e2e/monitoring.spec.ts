import { expect, test } from "@playwright/test";
import {
  adminInsert, adminSelect, createUser, createWorkspaceWithProduct, deleteUser, seedMentions, signInPath, type FixtureMention, type TestUser,
} from "./support";

// Automatic Smart Monitoring. Synthetic fixtures only; no source is ever called.
// The e2e workspace is on the Free plan (checks at most every 24 h; boosts down to 6 h).
let user: TestUser | null = null;
let ids = { workspaceId: "", productId: "" };

const FIXTURES: FixtureMention[] = [
  ...Array.from({ length: 12 }, (_, i) => ({ source: "hackernews" as const, externalId: `e2e-m-hn-${i}`, title: `FixtureFlow thread ${i}`, hoursAgo: 2 + i * 12, author: `hn${i}` })),
  { source: "github", externalId: "e2e-m-gh-1", title: "FixtureFlow export bug", hoursAgo: 30 },
];

test.beforeEach(async ({ page }) => {
  user = await createUser();
  ids = await createWorkspaceWithProduct(user);
  await seedMentions(ids.productId, ids.workspaceId, FIXTURES, 30);
  await page.goto(await signInPath(user.email, "/monitoring"));
  await expect(page).toHaveURL(/\/monitoring$/);
});

test.afterEach(async () => {
  if (user) await deleteUser(user.id);
  user = null;
});

test("simple view: summary, keywords and platforms ranked by mention count, no technical settings up front", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Monitoring", level: 1, exact: true })).toBeVisible();
  for (const mode of ["Eco", "Balanced", "Priority"]) await expect(page.getByRole("radio", { name: new RegExp(mode) })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save mode" })).toHaveCount(0);

  const stat = (label: string) => page.locator("div", { has: page.getByText(label, { exact: true }) }).last();
  await expect(stat("Total mentions · last 30 days")).toContainText("13");
  await expect(stat("Active platforms")).toContainText("3");
  await expect(stat("Keywords monitored")).toContainText("1");

  // Platforms: ranked by unique relevant mentions; Stack Overflow was never scanned, so it has no rank (not "0").
  const table = page.getByRole("table", { name: "Overall platform performance" });
  const rows = table.getByRole("row");
  await expect(rows.nth(1)).toContainText("Hacker News");
  await expect(rows.nth(1)).toContainText("12");
  await expect(rows.nth(1)).toContainText("92%");
  await expect(rows.nth(2)).toContainText("GitHub");
  await expect(rows.nth(3)).toContainText("Stack Overflow");
  await expect(rows.nth(3).getByRole("cell").first()).toHaveText("–");

  // Keyword: total, best platform; expanding shows that keyword's own platform ranking.
  const keywords = page.getByRole("list", { name: "Keyword performance" });
  await expect(keywords).toContainText("FixtureFlow");
  await expect(keywords).toContainText("13 mentions");
  await expect(keywords).toContainText("Best: Hacker News");
  await keywords.getByText("FixtureFlow", { exact: true }).click();
  const perPlatform = page.getByRole("list", { name: "FixtureFlow platform ranking" });
  await expect(perPlatform.getByRole("listitem").nth(0)).toContainText("1.Hacker News");
  await expect(perPlatform.getByRole("listitem").nth(1)).toContainText("2.GitHub");
  await expect(perPlatform.getByRole("listitem").nth(2)).toContainText("Not scanned yet");

  // The reporting period changes the window: a 7-day view only counts what was published in it.
  await page.goto("/monitoring?range=7d");
  await expect(stat("Total mentions · last 7 days")).toContainText("13");
});

test("each keyword has its own platform ranking; growth is shown but doesn't change rank", async ({ page }) => {
  await adminInsert("internal_plan_grants", {
    workspace_id: ids.workspaceId, plan_id: "pro", reason: "development", granted_by: "e2e-monitoring", expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  });
  await adminInsert("product_aliases", { workspace_id: ids.workspaceId, product_id: ids.productId, term: "Flowctl", kind: "custom", enabled: true, source: "user" });
  // Flowctl: GitHub 3 > Hacker News 1. FixtureFlow: Hacker News 12 > GitHub 1 (fixtures). Two posts match both keywords.
  await seedMentions(ids.productId, ids.workspaceId, [
    { source: "github", externalId: "e2e-k-gh-1", title: "flowctl crash", hoursAgo: 5, terms: ["Flowctl"] },
    { source: "github", externalId: "e2e-k-gh-2", title: "flowctl and FixtureFlow", hoursAgo: 6, terms: ["Flowctl", "FixtureFlow"] },
    { source: "github", externalId: "e2e-k-gh-3", title: "flowctl docs", hoursAgo: 7, terms: ["flowctl"] },
    { source: "hackernews", externalId: "e2e-k-hn-1", title: "Show HN: flowctl", hoursAgo: 8, terms: ["Flowctl"] },
    // Previous 30 days: GitHub grew from 1, Hacker News had 10 (so HN shrank) — ranks still follow counts.
    { source: "hackernews", externalId: "e2e-k-hn-old", title: "old", hoursAgo: 24 * 40, terms: ["FixtureFlow"] },
  ], 70);
  await page.reload();

  const keywords = page.getByRole("list", { name: "Keyword performance" });
  await keywords.getByText("Flowctl", { exact: true }).click();
  const flow = page.getByRole("list", { name: "Flowctl platform ranking" });
  await expect(flow.getByRole("listitem").nth(0)).toContainText("1.GitHub");
  await expect(flow.getByRole("listitem").nth(0)).toContainText("3");
  await expect(flow.getByRole("listitem").nth(1)).toContainText("2.Hacker News");

  // FixtureFlow keeps Hacker News first; the shared post counts for both keywords...
  await expect(keywords.getByRole("listitem").filter({ hasText: "FixtureFlow" }).first()).toContainText("14 mentions");
  await expect(keywords.getByRole("listitem").filter({ hasText: "Flowctl" }).first()).toContainText("4 mentions");
  // ...but only once in the platform totals (12 + 1 + 4 new GitHub/HN posts = 17 unique).
  const stat = (label: string) => page.locator("div", { has: page.getByText(label, { exact: true }) }).last();
  await expect(stat("Total mentions · last 30 days")).toContainText("17");
  // Hacker News: 13 now vs 1 before (+1200%); GitHub: 4 vs 0 (no growth figure). Hacker News still ranks by count.
  const rows = page.getByRole("table", { name: "Overall platform performance" }).getByRole("row");
  await expect(rows.nth(1)).toContainText("Hacker News");
  await expect(rows.nth(1)).toContainText("+1200%");
  await expect(rows.nth(2)).toContainText("GitHub");
});

test("ranking from stored activity shows in the platform table", async ({ page }) => {
  // Enough completed checks for Hacker News to leave discovery (GitHub stays new).
  for (const daysAgo of [2, 1]) {
    await adminInsert("coverage_windows", {
      workspace_id: ids.workspaceId, product_id: ids.productId, provider: "hackernews", status: "complete",
      window_start: new Date(Date.now() - (daysAgo + 1) * 86_400_000).toISOString(), window_end: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
    });
  }
  // The arrival-rate engine learns from checks: 3 observed checks over 3 days (about 2 results/day, all relevant).
  const [hnQuery] = await adminSelect<Array<{ id: string }>>(`monitoring_queries?product_id=eq.${ids.productId}&provider=eq.hackernews&select=id`);
  await adminInsert("arrival_estimates", {
    query_id: hnQuery!.id, workspace_id: ids.workspaceId, product_id: ids.productId, platform: "hackernews", stream: "default",
    raw_alpha: 6.5, raw_beta: 73, rel_alpha: 6.5, rel_beta: 73, observations: 3, exposure_hours: 72, last_observed_at: new Date().toISOString(),
  });
  // Resuming scanning re-ranks the product from stored data (no API calls).
  await page.getByRole("button", { name: "Stop scan" }).click();
  await page.getByRole("dialog", { name: "Stop scanning FixtureFlow?" }).getByRole("button", { name: "Stop scan" }).click();
  await page.getByRole("button", { name: "Resume scanning" }).click();
  await expect(page.getByRole("button", { name: "Stop scan" })).toBeVisible();

  await expect.poll(() => adminSelect<Array<{ platform: string; phase: string; rank: number | null; mentions_7d: number }>>(
    `platform_activity?product_id=eq.${ids.productId}&select=platform,phase,rank,mentions_7d&order=platform`,
  ).then((r) => r.map((x) => `${x.platform}:${x.phase}:${x.rank}:${x.mentions_7d}`).join(" "))).toContain("hackernews:ranked:1:12");

  await page.reload();
  const hn = page.getByRole("table", { name: "Overall platform performance" }).getByRole("row").filter({ hasText: "Hacker News" });
  await expect(hn).toContainText("12");
  await expect(hn).toContainText("every 24 h");
});

test("Stop scan parks every search and ends a running historical search; Resume makes them due again", async ({ page }) => {
  await page.getByRole("button", { name: "Stop scan" }).click();
  const dialog = page.getByRole("dialog", { name: "Stop scanning FixtureFlow?" });
  await dialog.getByRole("button", { name: "Stop scan" }).click();
  await expect(page.getByTestId("scan-stopped")).toContainText("Scanning stopped");
  const summary = page.getByRole("region", { name: "Summary" });
  await expect(summary.locator("div", { has: page.getByText("Next scan", { exact: true }) }).last()).toContainText("Stopped");
  const runs = await adminSelect<Array<{ next_run_at: string }>>(`monitoring_queries?product_id=eq.${ids.productId}&select=next_run_at`);
  expect(runs.length).toBeGreaterThan(0);
  expect(runs.every((r) => r.next_run_at === "infinity"), "no search ever comes due while stopped").toBe(true);
  // Starting a historical search is refused while stopped.
  await page.getByRole("button", { name: "Start historical search" }).click();
  await expect(page.getByText("Scanning is stopped for this product")).toBeVisible();

  await page.getByRole("button", { name: "Resume scanning" }).click();
  await expect(page.getByTestId("scan-stopped")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Stop scan" })).toBeVisible();
  const after = await adminSelect<Array<{ next_run_at: string }>>(`monitoring_queries?product_id=eq.${ids.productId}&enabled=eq.true&select=next_run_at`);
  expect(after.every((r) => r.next_run_at !== "infinity" && Date.parse(r.next_run_at) <= Date.now() + 25 * 3_600_000)).toBe(true);
});

test("mobile: platforms become cards with no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(page.getByRole("list", { name: "Overall platform performance" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Overall platform performance" })).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

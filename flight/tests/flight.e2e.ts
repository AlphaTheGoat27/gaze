import { expect, test, type Page } from "@playwright/test";

interface Snapshot {
  heading: number;
  altitude: number;
}

async function snapshot(page: Page): Promise<Snapshot> {
  return page.evaluate(() => {
    const s = window.__flightDebug?.getState();
    return { heading: s?.heading ?? -1, altitude: s?.altitude ?? -1 };
  });
}

/** Signed difference in degrees, -180..180. */
const turned = (from: number, to: number): number => ((to - from + 540) % 360) - 180;

async function flyScenario(page: Page, scenario: string, seconds: number): Promise<{ before: Snapshot; after: Snapshot }> {
  await page.goto(`/e2e?scenario=${scenario}`);
  await page.waitForFunction(() => window.__flightDebug !== undefined);
  // wait for the 3 second countdown to end and the plane to start flying
  await page.getByTestId("hud-score").waitFor({ timeout: 15_000 });
  await page.waitForTimeout(3500);
  const before = await snapshot(page);
  await page.waitForTimeout(seconds * 1000);
  return { before, after: await snapshot(page) };
}

test.describe("FLIGHT steering with scripted gaze", () => {
  test("looking left turns the plane left", async ({ page }) => {
    const { before, after } = await flyScenario(page, "left", 2);
    expect(turned(before.heading, after.heading)).toBeLessThan(-10);
  });

  test("looking right turns the plane right", async ({ page }) => {
    const { before, after } = await flyScenario(page, "right", 2);
    expect(turned(before.heading, after.heading)).toBeGreaterThan(10);
  });

  test("looking up climbs", async ({ page }) => {
    const { before, after } = await flyScenario(page, "up", 2);
    expect(after.altitude).toBeGreaterThan(before.altitude + 20);
  });

  test("looking down descends", async ({ page }) => {
    const { before, after } = await flyScenario(page, "down", 2);
    expect(after.altitude).toBeLessThan(before.altitude - 20);
  });

  test("tracking loss freezes the heading", async ({ page }) => {
    await page.goto("/e2e?scenario=lost");
    await page.waitForFunction(() => window.__flightDebug !== undefined);
    await expect(page.getByText("Tracking lost", { exact: false })).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    const first = await snapshot(page);
    await page.waitForTimeout(2000);
    const second = await snapshot(page);
    expect(Math.abs(turned(first.heading, second.heading))).toBeLessThan(2);
  });
});
import { expect, test } from "@playwright/test";

test.describe("FIND with scripted gaze", () => {
  test("dwelling on every target finds them all and shows the results", async ({ page }) => {
    await page.goto("/e2e?scenario=all&scene=beach");
    await expect(page.getByTestId("results-score")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("results-found")).toHaveText("5 / 5");
    await expect(page.getByTestId("results-incorrect")).toHaveText("0");
    const score = Number(await page.getByTestId("results-score").innerText());
    // 5 targets, each worth between 100 and 200
    expect(score).toBeGreaterThanOrEqual(500);
    expect(score).toBeLessThanOrEqual(1000);
  });

  test("a wrong object adds a miss and no score", async ({ page }) => {
    await page.goto("/e2e?scenario=wrong&scene=beach&time=6");
    await expect(page.getByTestId("results-score")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("results-found")).toHaveText("0 / 5");
    await expect(page.getByTestId("results-incorrect")).toHaveText("1");
    await expect(page.getByTestId("results-score")).toHaveText("0");
  });

  test("leaving early resets the dwell, coming back completes it", async ({ page }) => {
    await page.goto("/e2e?scenario=leave&scene=beach&time=8");
    await expect(page.getByTestId("results-score")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("results-found")).toHaveText("1 / 5");
  });

  test("the round ends when the timer runs out", async ({ page }) => {
    await page.goto("/e2e?scenario=idle&scene=beach&time=3");
    await expect(page.getByRole("alert")).toHaveText("Time is up", { timeout: 10_000 });
    await expect(page.getByTestId("results-score")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("results-found")).toHaveText("0 / 5");
  });
});
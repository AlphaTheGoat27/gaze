import { expect, test } from "@playwright/test";

test.describe("JUDGE with scripted gaze", () => {
  test("dwelling on every danger finds them all and the results explain each", async ({ page }) => {
    await page.goto("/e2e?script=all&scenario=airport");
    await expect(page.getByTestId("results-score")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("results-found")).toHaveText("2 / 2");
    await expect(page.getByTestId("result-unattended-red-bag")).toHaveAttribute("data-found", "true");
    await expect(page.getByTestId("result-red-alert-light")).toHaveAttribute("data-found", "true");
  });

  test("a safe object looked at for 3 s gives no point", async ({ page }) => {
    await page.goto("/e2e?script=safe&scenario=airport&time=6");
    await expect(page.getByTestId("results-score")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("results-found")).toHaveText("0 / 2");
    await expect(page.getByTestId("results-score")).toHaveText("0");
  });

  test("the round ends when the timer runs out and missed dangers are revealed", async ({ page }) => {
    await page.goto("/e2e?script=idle&scenario=road&time=3");
    await expect(page.getByRole("alert")).toHaveText("Time is up", { timeout: 10_000 });
    await expect(page.getByTestId("results-found")).toHaveText("0 / 2", { timeout: 10_000 });
    await expect(page.getByTestId("result-pedestrian-crossing-on-red")).toHaveAttribute("data-found", "false");
  });
});
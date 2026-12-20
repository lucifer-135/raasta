import { expect, test } from "@playwright/test"

test("after quick clicks the panel and the map both show the last choice", async ({ page }) => {
  await page.goto("/")
  const map = page.locator(".map")
  await page.getByRole("button", { name: "Play the storm" }).click()
  await page.getByRole("button", { name: "Open the planned bridge" }).click()
  await expect(map).toHaveAttribute("data-run", "2025-09-08/storm/juhi-khalwa")
  await page.getByLabel("Storm").selectOption("2025-08-04")
  await expect(page.getByRole("heading", { name: "4 August 2025" })).toBeVisible()
  await expect(map).toHaveAttribute("data-run", "2025-08-04/normal/none")
})

test("Juhi Khalwa can be closed on its own", async ({ page }) => {
  await page.goto("/")
  await page.getByLabel("Storm").selectOption("juhi-only")
  await page.getByRole("button", { name: "Close the underpass" }).click()
  await expect(page.locator(".map")).toHaveAttribute("data-run", "juhi-only/storm/none")
  await expect(page.locator(".maplibregl-marker", { hasText: "Juhi Khalwa underpass" })).toContainText("Closed")
})

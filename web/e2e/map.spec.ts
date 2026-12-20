import { expect, test } from "@playwright/test"

test("Play marks Juhi Khalwa closed on the map", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByText("planning model, not a flood warning")).toBeVisible()
  await page.getByRole("button", { name: "Play the storm" }).click()
  const label = page.locator(".maplibregl-marker", { hasText: "Juhi Khalwa underpass" })
  await expect(label).toContainText("Closed")
  await expect(page.locator(".map")).toHaveAttribute("data-run", "2025-09-08/storm/none")
})

test("without WebGL 2 the storm picker still works", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
      return args[0] === "webgl2" ? null : original.apply(this, args)
    } as typeof original
  })
  await page.goto("/")
  await expect(page.getByText("The map needs WebGL 2")).toBeVisible()
  await page.getByLabel("Storm").selectOption("2025-07-05")
  await expect(page.getByRole("heading", { name: "5 July 2025" })).toBeVisible()
})

import { expect, test, type Page } from "@playwright/test"

// What a visitor sees when the internet connection fails.

const DATA_FILES = 12 // the city, five storms, the single closure and five test results
const NO_CONNECTION = "The map data could not be loaded. Check the internet connection."
const map = (page: Page) => page.locator(".map")
const chooseStorm = (page: Page, id: string) => page.getByRole("combobox", { name: "Storm" }).selectOption(id)

test.use({ contextOptions: { reducedMotion: "reduce" } })

test("a storm that does not load leaves the rest of the app working and can be tried again", async ({ page }) => {
  let connected = false
  await page.route("**/runs/2025-07-05.json", (route) => (connected ? route.continue() : route.abort()))
  await page.goto("/")
  await expect(map(page)).toHaveAttribute("data-run", "2025-09-08/normal/none")

  await chooseStorm(page, "2025-07-05")
  await expect(page.getByRole("alert")).toContainText(NO_CONNECTION)
  await chooseStorm(page, "2025-08-04")
  await expect(map(page)).toHaveAttribute("data-run", "2025-08-04/normal/none")
  await expect(page.getByRole("alert")).toHaveCount(0)

  await chooseStorm(page, "2025-07-05")
  await expect(page.getByRole("alert")).toBeVisible()
  connected = true
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(map(page)).toHaveAttribute("data-run", "2025-07-05/normal/none")
  await expect(page.getByRole("alert")).toHaveCount(0)
})

test("the map is drawn without its buildings when they do not load", async ({ page }) => {
  await page.route("**/buildings.bin", (route) => route.abort())
  await page.goto("/")
  await page.getByRole("button", { name: "Play the storm" }).click()
  await expect(map(page)).toHaveAttribute("data-run", "2025-09-08/storm/none")
})

test("once everything is loaded, only new reports, photos and questions need a connection", async ({ page, context }) => {
  await page.goto("/")
  await expect(map(page)).toHaveAttribute("data-run", "2025-09-08/normal/none")
  const files = () => performance.getEntriesByType("resource").filter(({ name }) => /\/data\/.+\.json$/.test(name)).length
  await expect.poll(() => page.evaluate(files)).toBe(DATA_FILES)
  await context.setOffline(true)

  for (const id of ["2025-06-19", "2025-06-29", "2025-07-05", "2025-08-04"]) {
    await chooseStorm(page, id)
    await page.getByRole("button", { name: "Play the storm" }).click()
    await expect(map(page)).toHaveAttribute("data-run", `${id}/storm/none`)
  }
  await page.getByRole("button", { name: "Duty sheet" }).click()
  await expect(page.getByRole("article", { name: "Duty sheet" })).toContainText("For a storm like 4 August 2025")
  await page.getByRole("button", { name: "How we tested" }).click()
  await expect(page.getByRole("article", { name: "How we tested" })).toContainText("6 of 8 checks passed.")
  await page.getByRole("button", { name: "Back to the map" }).click()

  await page.getByRole("button", { name: "Back to normal" }).click()
  await page.getByRole("button", { name: "जूही खलवा बंद हो तो ट्रैफिक किधर जाता है?" }).click()
  await expect(map(page)).toHaveAttribute("data-run", "juhi-only/storm/none")
})

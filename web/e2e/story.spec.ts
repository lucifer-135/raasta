import { expect, test } from "@playwright/test"

test("after quick clicks the panel and the map both show the last choice", async ({ page }) => {
  await page.goto("/")
  const map = page.locator(".map")
  await page.getByRole("button", { name: "Play the storm" }).click()
  await page.getByRole("button", { name: "Open the planned bridge" }).click()
  await expect(map).toHaveAttribute("data-run", "2025-09-08/storm/juhi-khalwa")
  await page.getByRole("combobox", { name: "Storm" }).selectOption("2025-08-04")
  await expect(page.getByRole("heading", { name: "4 August 2025" })).toBeVisible()
  await expect(map).toHaveAttribute("data-run", "2025-08-04/normal/none")
})

test("the panel lists a few flooded places first and the rest on request", async ({ page }) => {
  await page.goto("/")
  const places = page.locator(".reports li")
  await expect(places).toHaveCount(6)
  await expect(places.first()).toContainText("Juhi Khalwa underpass")
  await page.getByRole("button", { name: "Show all 23 places" }).click()
  await expect(places).toHaveCount(23)
  await page.getByRole("button", { name: "Show fewer places" }).click()
  await expect(places).toHaveCount(6)
})

test("Juhi Khalwa can be closed on its own", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("combobox", { name: "Storm" }).selectOption("juhi-only")
  await page.getByRole("button", { name: "Close the underpass" }).click()
  await expect(page.locator(".map")).toHaveAttribute("data-run", "juhi-only/storm/none")
  await expect(page.locator(".maplibregl-marker", { hasText: "Juhi Khalwa underpass" })).toContainText("Closed")
})

test("opening the planned bridge shortens the average trip", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Play the storm" }).click()
  const minutes = async (label: string) =>
    parseFloat(await page.locator(".trip dl > div", { hasText: label }).locator("dd").innerText())
  const flooded = await minutes("Flooded")
  await page.getByRole("button", { name: "Open the planned bridge" }).click()
  expect(await minutes("After the fix")).toBeLessThan(flooded)
  await expect(page.getByRole("status")).toContainText("cannot judge a wider bridge")
})

test("the bridges in the news are compared with the model, misses included", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Play the storm" }).click()
  const underpass = page.getByRole("table", { name: "Where the underpass traffic goes" })
  const row = (name: string) => underpass.getByRole("row", { name })
  await expect(row("Naya Flyover")).toContainText("Match")
  await expect(row("Govindnagar Flyover")).toContainText("Match")
  await expect(row("Jhakarkati Flyover")).toContainText("Miss")
  const storm = page.getByRole("table", { name: "Where traffic moves in the whole storm" })
  await expect(storm.getByRole("row", { name: "Govindnagar Flyover" })).toContainText("Too close to call")
})

test("a storm with no clear first repair says so", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("combobox", { name: "Storm" }).selectOption("2025-06-29")
  await page.getByRole("button", { name: "Play the storm" }).click()
  await expect(page.getByText("Too close to call. The four traffic settings")).toBeVisible()
  await expect(page.getByRole("button", { name: "Open the planned bridge" })).toBeVisible()
})

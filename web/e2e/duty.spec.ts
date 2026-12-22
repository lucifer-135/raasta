import { expect, test, type Page } from "@playwright/test"

// These tests are about the sheet. Without the moving traffic behind it they finish much sooner.
test.use({ contextOptions: { reducedMotion: "reduce" } })

const openSheet = async (page: Page) => {
  await page.getByRole("button", { name: "Duty sheet" }).click()
  return page.getByRole("article", { name: "Duty sheet" })
}
const pagesIn = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length

test("the duty sheet prints on one A4 page with the planning-model line", async ({ page }) => {
  await page.route("**/api/extract", (route) =>
    route.fulfill({ json: { place: "जूही खलवा पुल", date: "2025-09-08", depthCm: 76 } }),
  )
  await page.goto("/")
  // More added reports than the sheet has room for.
  await page.getByRole("button", { name: "Add a report" }).click()
  for (let i = 0; i < 8; i++) {
    await page.getByRole("textbox", { name: "Report" }).fill("जूही खलवा पुल में पानी भरा है।")
    await page.getByRole("button", { name: "Read the report" }).click()
    await page.getByRole("button", { name: "Add to your list" }).click()
  }
  const sheet = await openSheet(page)
  await expect(sheet).toContainText("For a storm like 8 September 2025")
  await expect(sheet).toContainText("76 cm of water, 8 September 2025")
  await expect(sheet).toContainText("2 more reports are in your list on screen.")

  await page.emulateMedia({ media: "print" })
  await expect(sheet.getByText("Planning model, not a flood warning.")).toBeVisible()
  await expect(sheet.getByText("Jhakarkati Flyover")).toBeVisible()
  await expect(page.locator(".map")).toBeHidden()
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden()
  expect(pagesIn(await page.pdf({ format: "A4" }))).toBe(1)

  await page.emulateMedia({ media: "screen" })
  await page.getByRole("button", { name: "हिंदी में" }).click()
  const hindi = page.getByRole("article", { name: "ड्यूटी शीट" })
  await expect(hindi).toContainText("8 सितंबर 2025 जैसी बारिश के लिए")
  await expect(hindi).toContainText("यह योजना मॉडल है, बाढ़ की चेतावनी नहीं।")
  await expect(hindi).toContainText("76 सेमी पानी, 8 सितंबर 2025")
  await page.emulateMedia({ media: "print" })
  expect(pagesIn(await page.pdf({ format: "A4" }))).toBe(1)
})

test("another storm changes the sheet, and an undecided one names no first place", async ({ page }) => {
  await page.goto("/")
  const sheet = await openSheet(page)
  await expect(sheet.getByRole("region", { name: "Pump first" })).toContainText("It flooded in 4 of the 5 storms.")
  await page.getByRole("combobox", { name: "Storm" }).selectOption("2025-06-29")
  await expect(sheet).toContainText("For a storm like 29 June 2025")
  await expect(sheet.getByRole("region", { name: "Pump first" })).toContainText("Too close to call")
  // On 4 August the model finds less traffic on every bridge that the news named a month later.
  await page.getByRole("combobox", { name: "Storm" }).selectOption("2025-08-04")
  await expect(sheet).toContainText("For a storm like 4 August 2025")
  await expect(sheet.getByRole("region", { name: "Bridges that need traffic staff" }).getByRole("listitem")).toHaveCount(1)
  await page.getByRole("button", { name: "Back to the map" }).click()
  await expect(sheet).toBeHidden()
})

test("the duty sheet works without WebGL 2", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await page.goto("/")
  await expect(await openSheet(page)).toContainText("Naya Flyover")
})

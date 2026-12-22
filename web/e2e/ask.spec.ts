import { expect, test, type Page } from "@playwright/test"

const answer = (page: Page) => page.locator(".ask .answer")
const ask = async (page: Page, question: string) => {
  await page.getByRole("textbox", { name: "Ask about the floods" }).fill(question)
  await page.getByRole("button", { name: "Ask", exact: true }).click()
}
const sortedAs = (page: Page, question: object) =>
  page.route("**/api/extract", (route) =>
    route.fulfill({ json: { language: "en", topic: "other", stormId: null, spotId: null, bridgeId: null, ...question } }),
  )

test("a question in Hindi plays its storm, moves the map and is answered in Hindi", async ({ page }) => {
  await sortedAs(page, { language: "hi", topic: "place", spotId: "fazalganj", stormId: "2025-07-05" })
  await page.goto("/")
  await expect(page.locator(".map")).toHaveAttribute("data-run", "2025-09-08/normal/none")
  await ask(page, "जुलाई में फजलगंज में पानी भरा था?")
  await expect(answer(page)).toContainText("5 में से 5 बारिशों में")
  await expect(answer(page)).toHaveAttribute("lang", "hi")
  await expect(page.locator(".map")).toHaveAttribute("data-run", "2025-07-05/storm/none")
  await expect(page.locator(".maplibregl-marker", { hasText: "Fazalganj to Kabadi Market" })).toBeInViewport()
})

test("a saved question is answered with no reading service", async ({ page }) => {
  let asked = 0
  await page.route("**/api/extract", (route) => {
    asked++
    return route.abort()
  })
  await page.goto("/")
  await page.getByRole("button", { name: "जूही खलवा बंद हो तो ट्रैफिक किधर जाता है?" }).click()
  await expect(answer(page)).toContainText("नया फ्लाईओवर और गोविंदनगर फ्लाईओवर")
  await expect(page.locator(".map")).toHaveAttribute("data-run", "juhi-only/storm/none")
  expect(asked).toBe(0)

  await ask(page, "Where do the cars go?")
  await expect(answer(page)).toHaveText("The reading service cannot be reached. Choose one of the saved questions instead.")
  await page.getByRole("button", { name: "What should the city fix first?" }).click()
  await expect(answer(page)).toContainText("Juhi Khalwa underpass. Keeping it open")
})

test("a question about trust opens the test page, and closing it goes back to the question", async ({ page }) => {
  await sortedAs(page, { topic: "tests" })
  await page.goto("/")
  await ask(page, "Can I trust this?")
  await expect(page.getByRole("article", { name: "How we tested" })).toBeVisible()
  await page.getByRole("button", { name: "Back to the map" }).click()
  await expect(page.getByRole("textbox", { name: "Ask about the floods" })).toBeFocused()
})

for (const [what, moveOn, stays] of [
  [
    "another storm",
    (page: Page) => page.getByRole("combobox", { name: "Storm" }).selectOption("2025-08-04"),
    (page: Page) => expect(page.locator(".map")).toHaveAttribute("data-run", "2025-08-04/normal/none"),
  ],
  [
    "the report page",
    (page: Page) => page.getByRole("button", { name: "Add a report" }).click(),
    (page: Page) => expect(page.getByRole("heading", { name: "Add a flood report" })).toBeVisible(),
  ],
] as const)
  test(`an answer that arrives late does not take the user away from ${what}`, async ({ page }) => {
    let answerNow = () => {}
    const held = new Promise<void>((resolve) => (answerNow = resolve))
    await page.route("**/api/extract", async (route) => {
      await held
      await route.fulfill({
        json: { language: "en", topic: "traffic", stormId: "2025-07-05", spotId: null, bridgeId: null },
      })
    })
    await page.goto("/")
    await expect(page.locator(".map")).toHaveAttribute("data-run", "2025-09-08/normal/none")
    await ask(page, "Where did traffic go on 5 July?")
    await moveOn(page)
    const answered = page.waitForResponse("**/api/extract")
    answerNow()
    await answered
    await page.waitForTimeout(1000) // long enough for the answer to change the map, if it still could
    await stays(page)
  })

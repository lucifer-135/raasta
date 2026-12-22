import { expect, test, type Page } from "@playwright/test"

// Faults that came up when the site was used like a visitor would use it.

const open = async (page: Page) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto("/")
  await page.locator(".map[data-run]").waitFor()
}

test("the header names the app, and the browser tab and phones get its icon", async ({ page, request }) => {
  await open(page)
  const header = page.getByRole("banner")
  await expect(header.getByRole("img", { name: "Raasta", exact: true })).toBeVisible()
  await expect(header.getByText("रास्ता")).toBeVisible()

  const icon = await page.locator('link[rel="icon"]').getAttribute("href")
  const drawing = await (await request.get(icon!)).text()
  expect(drawing, "a tab icon needs a square field to use its few pixels").toContain('viewBox="0 0 64 64"')

  const phoneIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href", { timeout: 2000 })
  const picture = await request.get(phoneIcon!)
  expect(picture.headers()["content-type"]).toBe("image/png")
})

test("Escape and the browser's Back button close a page instead of leaving the site", async ({ page }) => {
  await open(page)
  const opener = page.getByRole("button", { name: "Duty sheet" })
  const sheet = page.getByRole("article", { name: "Duty sheet" })
  await opener.click()
  await expect(sheet).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()
  await expect(opener).toBeFocused()

  await opener.click()
  await page.getByRole("button", { name: "How we tested" }).click()
  await page.goBack()
  await expect(page.getByRole("article", { name: "How we tested" })).toBeHidden()
  await expect(sheet).toBeHidden()
  await expect(page.locator(".map")).toBeInViewport()

  await page.getByRole("button", { name: "Add a report" }).click()
  await page.goBack()
  await expect(page.getByRole("heading", { name: "8 September 2025" })).toBeVisible()
})

for (const [width, height] of [[1360, 760], [1280, 720], [1024, 700], [780, 390]]) {
  test(`the header keeps to one line in a window ${width} pixels wide`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto("/")
    await expect(page.getByRole("button", { name: "Play the storm" })).toBeEnabled()
    const bar = await page.locator(".bar").boundingBox()
    expect(bar!.height).toBeLessThan(75)
    await expect(page.getByText("Planning model, not a flood warning.").first()).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  })
}

test("another storm starts at the top of the panel", async ({ page }) => {
  await open(page)
  const panel = page.locator(".panel")
  await page.getByRole("button", { name: "Play the storm" }).click()
  await panel.evaluate((element) => element.scrollTo(0, 900))
  await page.getByRole("combobox", { name: "Storm" }).selectOption("2025-07-05")
  await expect(page.getByRole("heading", { name: "5 July 2025" })).toBeInViewport()
})

test("a new report does not keep the details of the one before", async ({ page }) => {
  await page.route("**/api/extract", (route) => route.fulfill({ json: { place: "Panki", date: null, depthCm: 40 } }))
  await open(page)
  await page.getByRole("button", { name: "Add a report" }).click()
  await page.getByRole("textbox", { name: "Report" }).fill("40 cm of water in Panki")
  await page.getByRole("button", { name: "Read the report" }).click()
  const details = page.getByRole("heading", { name: "Check the details" })
  await expect(details).toBeVisible()
  await page.getByRole("button", { name: "Main road, full date" }).click()
  await expect(details).toBeHidden()
  await expect(page.locator(".maplibregl-marker", { hasText: "New report" })).toHaveCount(0)
})

test("the zoom out button stops when the whole city is in view", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 }) // wide enough for the edge of the map to stop it first
  await open(page)
  const zoomOut = page.getByRole("button", { name: "Zoom out" })
  for (let i = 0; i < 4 && (await zoomOut.isEnabled()); i++) await zoomOut.click()
  await expect(zoomOut).toBeDisabled()
})

test("playing a storm brings it into view", async ({ page }) => {
  await open(page)
  const label = page.locator(".maplibregl-marker", { hasText: "Juhi Khalwa underpass" })
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Zoom in" }).click()
  await page.locator(".maplibregl-canvas").focus()
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowDown")
  await expect(label).not.toBeInViewport()
  await page.getByRole("button", { name: "Play the storm" }).click()
  await expect(label).toBeInViewport()
})

test("labels on the map do not cover each other", async ({ page }) => {
  await open(page)
  const covered = () =>
    page.evaluate(() => {
      const plates = [...document.querySelectorAll<HTMLElement>(".maplibregl-marker")]
        .filter((label) => getComputedStyle(label).opacity !== "0" && label.offsetWidth > 0)
        .map((label) => ({ name: label.textContent, box: label.querySelector("span")!.getBoundingClientRect() }))
      return plates.flatMap((a, i) =>
        plates
          .slice(i + 1)
          .filter(
            ({ box }) =>
              a.box.left < box.right && box.left < a.box.right && a.box.top < box.bottom && box.top < a.box.bottom,
          )
          .map((b) => `${a.name} and ${b.name}`),
      )
    })
  await expect.poll(covered).toEqual([])
  await page.getByRole("button", { name: "Play the storm" }).click()
  await expect.poll(covered).toEqual([])
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Zoom out" }).click()
  await expect.poll(covered).toEqual([])
})

import { readFileSync } from "node:fs"
import { expect, test, type Page } from "@playwright/test"

type StoredCheck = { claim: string; target: string; result: string; passed: boolean }
const checks: StoredCheck[] = JSON.parse(readFileSync("public/data/checks.json", "utf8"))

const NOTICE = "Planning model, not a flood warning."
const CONTROLS = "button, select, input, textarea, a[href], canvas[tabindex]"

/** Blocks everything that is not the address under test and lists what was asked for. */
async function blockOtherWebsites(page: Page): Promise<string[]> {
  const own = new URL(test.info().project.use.baseURL!).hostname
  const asked: string[] = []
  await page.context().route(
    (url) => url.protocol.startsWith("http") && url.hostname !== own,
    (route) => {
      asked.push(route.request().url())
      return route.abort()
    },
  )
  return asked
}

async function expectNoSidewaysScroll(page: Page) {
  const wide = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll(".panel, .overlay")]
      .filter((box) => box.scrollWidth > box.clientWidth)
      .map((box) => `${box.tagName}.${box.className} is ${box.scrollWidth} wide in ${box.clientWidth}`),
  )
  expect(wide).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width)
}

async function expectTallButtons(page: Page) {
  const short = await page.evaluate(() =>
    [...document.querySelectorAll("button, select, input")]
      .filter((control) => control.checkVisibility({ visibilityProperty: true }))
      .filter((control) => control.getBoundingClientRect().height < 44)
      .map((control) => `${control.textContent || control.id || control.className}`),
  )
  expect(short).toEqual([])
}

const SCREENS = [
  { name: "a laptop", use: { viewport: { width: 1280, height: 800 } }, phone: false },
  { name: "a phone", use: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }, phone: true },
]

for (const { name, use, phone } of SCREENS) {
  test.describe(`on ${name}`, () => {
    test.use(use)

    test("the whole demo asks no other website for anything", async ({ page }) => {
      const asked = await blockOtherWebsites(page)
      const look = async () => {
        await expect(page.getByText(NOTICE).first()).toBeInViewport()
        await expectNoSidewaysScroll(page)
        if (phone) await expectTallButtons(page)
      }
      const map = page.locator(".map")
      await page.goto("/")
      await expect(map).toHaveAttribute("data-run", "2025-09-08/normal/none")
      await look()

      await page.getByRole("button", { name: "Play the storm" }).click()
      await expect(map).toHaveAttribute("data-run", "2025-09-08/storm/none")
      const bridges = page.getByRole("table", { name: "Where the underpass traffic goes" })
      await expect(bridges.getByRole("row", { name: "Naya Flyover" })).toContainText("Match")
      await expect(bridges.getByRole("row", { name: "Jhakarkati Flyover" })).toContainText("Miss")
      await look()

      await page.getByRole("button", { name: "Open the planned bridge" }).click()
      await expect(map).toHaveAttribute("data-run", "2025-09-08/storm/juhi-khalwa")
      // The effect is on the map, so the map and the trip times must be on screen with the button.
      await expect(map).toBeInViewport({ ratio: 0.9 })
      await expect(page.getByText("After the fix")).toBeInViewport()
      await look()

      await page.getByRole("button", { name: "Duty sheet" }).click()
      const sheet = page.getByRole("article", { name: "Duty sheet" })
      await expect(sheet).toContainText("Juhi Khalwa underpass")
      await look()

      await page.getByRole("button", { name: "How we tested" }).click()
      const tests = page.getByRole("article", { name: "How we tested" })
      await expect(sheet).toBeHidden()
      await expect(tests).toContainText("6 of 8 checks passed. Missed checks come first.")
      for (const { claim, target, result, passed } of checks) {
        const check = tests.getByRole("region", { name: claim })
        await expect(check).toContainText(target)
        await expect(check).toContainText(result)
        await expect(check.getByText(passed ? "Passed" : "Missed", { exact: true })).toBeVisible()
      }
      await expect(tests.getByRole("region", { name: /in Hindi news/ })).toContainText("175 of 180")
      await expect(tests.getByRole("region", { name: /from a photo/ })).toContainText("No real phone photo is in this test.")
      await expect(tests.getByRole("region", { name: /whole newspaper page/ })).toContainText("117 of 180")
      await expect(tests.getByRole("region", { name: /question box/ })).toContainText("45 of 50")
      await expect(tests.getByRole("region", { name: "Where the model falls short" }).getByRole("listitem")).toHaveCount(4)
      await look()

      await page.getByRole("button", { name: "Back to the map" }).click()
      await expect(tests).toBeHidden()
      await expect(map).toBeInViewport()
      expect(asked).toEqual([])
    })
  })
}

test("the Tab key reaches every control on every screen", async ({ page }) => {
  await page.goto("/")
  await expect(page.locator(".map")).toHaveAttribute("data-run", "2025-09-08/normal/none")
  const expectAllReached = async () => {
    // Controls behind a sheet must be out of reach, so they are looked for by what lies on top.
    const wanted = await page.evaluate((controls) => {
      const shown = [...document.querySelectorAll<HTMLElement>(controls)].filter(
        (control) => !control.matches(":disabled") && control.checkVisibility({ visibilityProperty: true }),
      )
      shown.forEach((control, i) => (control.dataset.stop = String(i)))
      ;(document.activeElement as HTMLElement | null)?.blur()
      return shown.map((control, i) => `${i} ${control.textContent || control.id || control.className}`)
    }, CONTROLS)
    const reached = new Set<string>()
    for (let i = 0; i < wanted.length + 3; i++) {
      await page.keyboard.press("Tab")
      reached.add(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.stop ?? "none"))
    }
    expect(wanted.filter((control) => !reached.has(control.split(" ")[0]))).toEqual([])
  }
  const press = async (button: string) => {
    await page.getByRole("button", { name: button }).focus()
    await page.keyboard.press("Enter")
  }
  await press("Play the storm")
  await expect(page.getByRole("button", { name: "Open the planned bridge" })).toBeVisible()
  await expectAllReached()

  for (const [opener, title] of [["Duty sheet", "Duty sheet"], ["How we tested", "How we tested"]]) {
    await press(opener)
    await expect(page.getByRole("article", { name: title })).toBeVisible()
    await expect(page.getByRole("button", { name: "Zoom in" })).toBeHidden()
    await expectAllReached()
    await press("Back to the map")
    await expect(page.getByRole("button", { name: opener })).toBeFocused()
  }
})

test("a report can be placed on the map from the keyboard", async ({ page }) => {
  await page.route("**/api/extract", (route) =>
    route.fulfill({ json: { place: "तिलक नगर", date: null, depthCm: null } }),
  )
  await page.goto("/")
  await page.getByRole("button", { name: "Add a report" }).click()
  await page.getByRole("textbox", { name: "Report" }).fill("तिलक नगर में पानी भरा है।")
  await page.getByRole("button", { name: "Read the report" }).click()
  const add = page.getByRole("button", { name: "Add to your list" })
  await expect(add).toBeDisabled()
  await page.locator(".maplibregl-canvas").focus()
  await page.keyboard.press("Enter")
  await expect(page.locator(".maplibregl-marker", { hasText: "New report" })).toBeInViewport()
  await expect(add).toBeEnabled()
})

import { expect, test } from "@playwright/test"

test("Play marks Juhi Khalwa closed on the map", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByText("planning model, not a flood warning")).toBeVisible()
  const label = page.locator(".maplibregl-marker", { hasText: "Juhi Khalwa underpass" })
  await expect(label).toBeVisible()
  await expect(label).not.toContainText("Closed")
  await page.getByRole("button", { name: "Play the storm" }).click()
  await expect(label).toContainText("Closed")
  await expect(page.locator(".map")).toHaveAttribute("data-run", "2025-09-08/storm/none")
})

test("the 3D scene draws without a graphics error", async ({ page }) => {
  // A shader that fails to compile only leaves its part of the city undrawn and logs an error.
  const errors: string[] = []
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()))
  page.on("pageerror", (error) => errors.push(error.message))
  await page.goto("/")
  await page.getByRole("button", { name: "Play the storm" }).click()
  await expect(page.locator(".map")).toHaveAttribute("data-run", "2025-09-08/storm/none")
  await page.getByRole("button", { name: "Open the planned bridge" }).click()
  const bridge = page.locator(".maplibregl-marker", { hasText: "Planned bridge" })
  await expect(bridge).toBeVisible()
  await page.getByRole("button", { name: "Undo the fix" }).click()
  await expect(bridge).toHaveCount(0)
  expect(errors).toEqual([])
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
  await page.getByRole("combobox", { name: "Storm" }).selectOption("2025-07-05")
  await expect(page.getByRole("heading", { name: "5 July 2025" })).toBeVisible()
})

test("the map comes back when the browser needs a while to give its graphics back", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
      return args[0] === "webgl2" && "graphicsGone" in window ? null : original.apply(this, args)
    } as typeof original
  })
  await page.goto("/")
  await page.getByRole("button", { name: "Play the storm" }).click()
  await expect(page.locator(".map")).toHaveAttribute("data-run", "2025-09-08/storm/none")
  await page.locator(".map canvas").evaluate((element: HTMLCanvasElement) => {
    const context = element.getContext("webgl2")!
    Object.assign(window, { graphicsGone: true })
    context.getExtension("WEBGL_lose_context")!.loseContext()
  })
  await expect(page.getByText("The app is trying to bring the map back.")).toBeVisible()
  await expect(page.getByText("The map needs WebGL 2")).toHaveCount(0)
  await expect(page.getByRole("heading", { name: "8 September 2025" })).toBeVisible()
  await page.evaluate(() => Reflect.deleteProperty(window, "graphicsGone"))
  await expect(page.locator(".map")).toHaveAttribute("data-run", "2025-09-08/storm/none")
  await expect(page.locator(".maplibregl-marker", { hasText: "Closed Juhi Khalwa" })).toBeVisible()
  await expect(page.getByText("The app is trying to bring the map back.")).toHaveCount(0)
})

test("the map stops drawing while a sheet covers it, and starts again after", async ({ page }) => {
  await page.addInitScript(() => {
    const counted = window as typeof window & { draws: number }
    counted.draws = 0
    const original = WebGL2RenderingContext.prototype.drawElements
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      counted.draws++
      return original.apply(this, args)
    }
  })
  const drawsIn = async (ms: number) => {
    const count = () => page.evaluate(() => (window as typeof window & { draws: number }).draws)
    const before = await count()
    await page.waitForTimeout(ms)
    return (await count()) - before
  }
  await page.goto("/")
  await expect(page.locator(".map")).toHaveAttribute("data-run", "2025-09-08/normal/none")
  await page.getByRole("button", { name: "Duty sheet" }).click()
  await expect.poll(() => drawsIn(500)).toBe(0)
  await page.getByRole("button", { name: "Back to the map" }).click()
  await expect.poll(() => drawsIn(500)).toBeGreaterThan(0)
})

test("the key says what the lights are and what the water does not show", async ({ page }) => {
  await page.goto("/")
  const key = page.getByRole("list", { name: "Map key" })
  await expect(key).toContainText("Homes: one light for every 100 people")
  await expect(key).not.toContainText("Water")
  await expect(key).toContainText("the buildings are drawn taller than they are")
  await expect(page.getByText("Windows, shops and trees are only decoration.")).toBeVisible()
  await expect(page.getByText("© OpenStreetMap contributors, Google Open Buildings, WorldPop").first()).toBeVisible()
  await page.getByRole("button", { name: "Play the storm" }).click()
  await expect(key).toContainText("Water: a reported place, not how far it spread")
  // Every line has its own picture of what it looks like on the map.
  await expect(key.getByRole("listitem")).toHaveCount(7)
  expect(await key.locator("li > svg").count()).toBe(7)
})

test("the compass button shows the map from above, and in 3D again", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }) // without the moves between, which are slow to draw here
  await page.goto("/")
  await page.locator(".map[data-run]").waitFor()
  const needle = page.locator(".maplibregl-ctrl-compass .maplibregl-ctrl-icon")
  for (const tilt of [45, 62]) {
    if (tilt === 62) await page.getByRole("button", { name: "Play the storm" }).click()
    await expect(needle).toHaveAttribute("style", new RegExp(`rotateX\\(${tilt}deg\\)`))
    // Twice, because the button used to work only once.
    for (let round = 0; round < 2; round++) {
      await page.getByRole("button", { name: "Show the map from above" }).click()
      await expect(needle).toHaveAttribute("style", /rotateX\(0deg\)/)
      await page.getByRole("button", { name: "Show the map in 3D" }).click()
      await expect(needle).toHaveAttribute("style", new RegExp(`rotateX\\(${tilt}deg\\)`))
    }
  }
})

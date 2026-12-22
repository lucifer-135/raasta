import { afterEach, beforeEach, expect, test, vi } from "vitest"

const server = vi.fn<typeof fetch>()
let load: typeof import("./load")

beforeEach(async () => {
  // What was loaded stays in the module, so each test starts with a fresh copy.
  vi.resetModules()
  server.mockReset().mockImplementation(async (url) => Response.json({ stormId: String(url) }))
  vi.stubGlobal("fetch", server)
  load = await import("./load")
})
afterEach(() => vi.unstubAllGlobals())

test("a storm is loaded once and then kept", async () => {
  const first = await load.loadRuns("2025-07-05")
  expect(await load.loadRuns("2025-07-05")).toBe(first)
  expect(server).toHaveBeenCalledTimes(1)
})

test("a file that failed is loaded again the next time", async () => {
  server.mockRejectedValueOnce(new TypeError("Failed to fetch"))
  await expect(load.loadRuns("2025-07-05")).rejects.toThrow(
    "The map data could not be loaded. Check the internet connection.",
  )
  expect(await load.loadRuns("2025-07-05")).toMatchObject({ stormId: expect.stringContaining("2025-07-05") })
})

test("a file that is missing on the server is named", async () => {
  server.mockResolvedValueOnce(new Response("", { status: 404 }))
  await expect(load.loadRuns("nowhere")).rejects.toThrow("Could not load runs/nowhere.json (HTTP 404).")
})

test("keeping everything for later goes on after a file that fails", async () => {
  server.mockRejectedValueOnce(new TypeError("Failed to fetch"))
  await load.keepForLater(["2025-07-05", "2025-08-04"])
  const asked = server.mock.calls.map(([url]) => String(url))
  expect(asked.some((url) => url.endsWith("runs/2025-08-04.json"))).toBe(true)
  expect(asked.some((url) => url.endsWith("question_check.json"))).toBe(true)
})

import { afterEach, beforeEach, expect, test, vi } from "vitest"

const report = "जूही खलवा पुल में दो फीट पानी भर गया।"
const answer = { place: "जूही खलवा पुल", date: null, depth_value: 2, depth_unit: "ft" }
const modelReply = (text: string) =>
  Response.json({ output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text }] }] })
const send = (body: unknown, ip = "1.2.3.4") =>
  new Request("http://localhost/api/extract", {
    method: "POST",
    headers: { "x-forwarded-for": ip, "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  })

const service = vi.fn<typeof fetch>()
let POST: (request: Request) => Promise<Response>

beforeEach(async () => {
  // The request limit lives in the module, so each test starts with a fresh copy.
  vi.resetModules()
  vi.stubEnv("ADAPTION_API_KEY", "test-key")
  vi.spyOn(console, "error").mockImplementation(() => {})
  service.mockReset().mockImplementation(async () => modelReply(JSON.stringify(answer)))
  vi.stubGlobal("fetch", service)
  ;({ POST } = await import("../../api/extract"))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

test("a report comes back as fields", async () => {
  const response = await POST(send({ report }))
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ place: "जूही खलवा पुल", date: null, depthCm: 61 })
  const [url, init] = service.mock.calls[0]
  expect(url).toBe("https://api.prod.adaptionlabs.ai/api/v1/responses")
  expect(new Headers(init?.headers).get("authorization")).toBe("Bearer test-key")
})

test("another website cannot use the reading service through its visitors", async () => {
  // Browsers let any website send plain text here. They ask first before they send JSON, and this function does not agree.
  const elsewhere = new Request("http://localhost/api/extract", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: JSON.stringify({ report }),
  })
  expect((await POST(elsewhere)).status).toBe(415)
  expect(service).not.toHaveBeenCalled()
})

test("empty and over-long reports return 400", async () => {
  for (const body of [{ report: "" }, { report: "   " }, { report: "अ".repeat(2001) }, { report: 5 }, {}, null, "not json"]) {
    const response = await POST(send(body))
    expect(response.status).toBe(400)
    expect(await response.json()).toHaveProperty("error")
  }
  expect(service).not.toHaveBeenCalled()
})

test("the 11th request in a minute returns 429", async () => {
  vi.useFakeTimers()
  for (let i = 0; i < 10; i++) expect((await POST(send({ report }))).status).toBe(200)
  expect((await POST(send({ report }))).status).toBe(429)
  expect((await POST(send({ report }, "5.6.7.8"))).status).toBe(200)
  vi.advanceTimersByTime(60_001)
  expect((await POST(send({ report }))).status).toBe(200)
})

test("a missing key returns 503", async () => {
  vi.stubEnv("ADAPTION_API_KEY", "")
  expect((await POST(send({ report }))).status).toBe(503)
  expect(service).not.toHaveBeenCalled()
})

test("a slow service returns 504 after 25 s", async () => {
  vi.useFakeTimers()
  service.mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason))),
  )
  const pending = POST(send({ report }))
  await vi.advanceTimersByTimeAsync(24_900)
  expect(await Promise.race([pending, "still waiting"])).toBe("still waiting")
  await vi.advanceTimersByTimeAsync(200)
  expect((await pending).status).toBe(504)
})

test("the service's own request limit is passed on, so the user knows to wait", async () => {
  service.mockImplementationOnce(async () => new Response("", { status: 429 }))
  const response = await POST(send({ report }))
  expect(response.status).toBe(429)
  expect(await response.json()).toEqual({ error: "The reading service is busy. Wait a minute and try again." })
})

test("the log says what failed but never holds the report or the key", async () => {
  service.mockImplementationOnce(async () => new Response("", { status: 401 }))
  await POST(send({ report }))
  // A JSON error quotes the text it could not read, which can be part of the report.
  service.mockImplementationOnce(async () => modelReply(`{${report}}`))
  await POST(send({ report }))
  const logged = vi.mocked(console.error).mock.calls.map((call) => call.join(" "))
  expect(logged[0]).toContain("HTTP 401")
  expect(logged).toHaveLength(2)
  expect(logged.join()).not.toMatch(/जूही|test-key/)
})

test("a failing service or an unreadable reply returns 502 without its details", async () => {
  service.mockImplementationOnce(async () => new Response("secret detail", { status: 500 }))
  const failed = await POST(send({ report }))
  expect(failed.status).toBe(502)
  expect(await failed.text()).not.toContain("secret detail")
  service.mockImplementationOnce(async () => modelReply("sorry"))
  expect((await POST(send({ report }))).status).toBe(502)
  service.mockImplementationOnce(async () => {
    throw new TypeError("fetch failed")
  })
  expect((await POST(send({ report }))).status).toBe(502)
})

const photo = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="

test("a photo comes back as the text in it", async () => {
  service.mockImplementationOnce(async () => modelReply(`\n${report}\n`))
  const response = await POST(send({ photo }))
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ text: report })
  const sent = JSON.parse(String(service.mock.calls[0][1]?.body))
  expect(sent.input[0].content).toContainEqual({ type: "input_image", image_url: photo })
})

test("a photo without text gives an empty text, and a long one is cut to what the box holds", async () => {
  service.mockImplementationOnce(async () => modelReply("NO TEXT"))
  expect(await (await POST(send({ photo }))).json()).toEqual({ text: "" })
  service.mockImplementationOnce(async () => modelReply("अ".repeat(2500)))
  expect((await (await POST(send({ photo }))).json()).text).toHaveLength(2000)
})

test("only a picture of a sensible size is passed on, never a link", async () => {
  const tooLarge = `data:image/jpeg;base64,${"A".repeat(4_000_000)}`
  for (const bad of ["https://example.com/a.jpg", "data:image/svg+xml;base64,PHN2Zz4=", "data:image/jpeg;base64,", tooLarge, 5]) {
    expect((await POST(send({ photo: bad }))).status).toBe(400)
  }
  expect(service).not.toHaveBeenCalled()
})

test("a photo that cannot be read says so, and is not logged", async () => {
  service.mockImplementationOnce(async () => new Response("", { status: 500 }))
  const response = await POST(send({ photo }))
  expect(response.status).toBe(502)
  expect(await response.json()).toEqual({ error: "The reading service could not read this photo." })
  expect(vi.mocked(console.error).mock.calls.join()).not.toContain("base64")
})

test("photos and reports share one request limit", async () => {
  service.mockImplementation(async () => modelReply(JSON.stringify(answer)))
  for (let i = 0; i < 5; i++) {
    await POST(send({ photo }))
    await POST(send({ report }))
  }
  expect((await POST(send({ photo }))).status).toBe(429)
})

test("a question comes back as a topic and the ids the app knows", async () => {
  const sorted = { language: "hi", topic: "place", storm: null, place: "fazalganj", bridge: "london-bridge" }
  service.mockImplementation(async () => modelReply(JSON.stringify(sorted)))
  const response = await POST(send({ question: "फजलगंज में कितनी बार पानी भरा?" }))
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({
    language: "hi",
    topic: "place",
    stormId: null,
    spotId: "fazalganj",
    bridgeId: null,
  })
  const sent = JSON.parse(String(service.mock.calls[0][1]?.body))
  expect(sent).toMatchObject({ model: "gemma-4-31b-it", temperature: 0 })
  expect(sent.input).toContain("फजलगंज में कितनी बार पानी भरा?")
})

test("empty and over-long questions return 400", async () => {
  for (const question of ["", "  ", "अ".repeat(301), 5]) expect((await POST(send({ question }))).status).toBe(400)
  expect(service).not.toHaveBeenCalled()
})

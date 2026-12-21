// Vercel runs this file as a Node module, where a relative import needs the ".js" ending.
import { MAX_PHOTO_LENGTH, MAX_REPORT_LENGTH, ServiceError, askModel, askPhotoText } from "../src/report/extract.js"

const REQUESTS_PER_WINDOW = 10
const WINDOW_MS = 60_000
// The same report took from 0.7 to 12 seconds to read when it was tried on 21 December 2026.
const TIMEOUT_MS = 25_000

// Kept in the memory of each server instance, so it slows abuse down but cannot stop it.
const recentRequests = new Map<string, number[]>()

const PHOTO = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/

type Input = { kind: "report" | "photo"; content: string }

/**
 * Reads the fields of one flood report, or the text in one photo of a report. The report, the photo
 * and the key are never logged.
 */
export async function POST(request: Request): Promise<Response> {
  const input = inputFrom(await request.json().catch(() => null))
  if (!input) return failure(400, `Send a report of 1 to ${MAX_REPORT_LENGTH} characters, or a JPG, PNG or WebP photo.`)
  const key = process.env.ADAPTION_API_KEY
  if (!key) return failure(503, "The reading service is not set up here.")
  // Vercel sets this header itself, so a caller cannot choose the address.
  const caller = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown"
  if (isOverLimit(caller)) return failure(429, "Too many reports in one minute. Wait a minute and try again.")

  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS)
  try {
    if (input.kind === "photo") return Response.json({ text: await askPhotoText(input.content, key, timeout.signal) })
    return Response.json(await askModel(input.content, key, timeout.signal))
  } catch (error) {
    // Other messages can quote the report, so only their kind is logged. The caller gets neither.
    const cause = error instanceof ServiceError ? error.message : error instanceof Error ? error.name : "Unknown error"
    console.error(`Reading a ${input.kind} failed:`, cause)
    if (timeout.signal.aborted) return failure(504, "The reading service took too long to answer.")
    // The service allows 25 requests a minute for one key, shared by everyone who uses this app.
    if (error instanceof ServiceError && error.status === 429)
      return failure(429, "The reading service is busy. Wait a minute and try again.")
    return failure(502, `The reading service could not read this ${input.kind}.`)
  } finally {
    clearTimeout(timer)
  }
}

const failure = (status: number, error: string) => Response.json({ error }, { status })

function inputFrom(body: unknown): Input | null {
  if (typeof body !== "object" || body === null) return null
  if ("photo" in body) {
    // A link would make the service fetch any address a caller names, so only the picture itself is accepted.
    const ok = typeof body.photo === "string" && body.photo.length <= MAX_PHOTO_LENGTH && PHOTO.test(body.photo)
    return ok ? { kind: "photo", content: body.photo as string } : null
  }
  if (!("report" in body) || typeof body.report !== "string") return null
  const report = body.report.trim()
  return report.length > 0 && report.length <= MAX_REPORT_LENGTH ? { kind: "report", content: report } : null
}

function isOverLimit(caller: string): boolean {
  const oldest = Date.now() - WINDOW_MS
  for (const [address, times] of recentRequests) if (times[times.length - 1] <= oldest) recentRequests.delete(address)
  const recent = (recentRequests.get(caller) ?? []).filter((time) => time > oldest)
  if (recent.length >= REQUESTS_PER_WINDOW) return true
  recentRequests.set(caller, [...recent, Date.now()])
  return false
}

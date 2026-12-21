// Vercel runs this file as a Node module, where a relative import needs the ".js" ending.
import { MAX_REPORT_LENGTH, ServiceError, askModel } from "../src/report/extract.js"

const REQUESTS_PER_WINDOW = 10
const WINDOW_MS = 60_000
// The same report took from 0.7 to 12 seconds to read when it was tried on 21 December 2026.
const TIMEOUT_MS = 25_000

// Kept in the memory of each server instance, so it slows abuse down but cannot stop it.
const recentRequests = new Map<string, number[]>()

/** Reads one flood report. The report and the key are never logged. */
export async function POST(request: Request): Promise<Response> {
  const report = await reportFrom(request)
  if (!report) return failure(400, `Paste a report of 1 to ${MAX_REPORT_LENGTH} characters.`)
  const key = process.env.ADAPTION_API_KEY
  if (!key) return failure(503, "The reading service is not set up here.")
  // Vercel sets this header itself, so a caller cannot choose the address.
  const caller = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown"
  if (isOverLimit(caller)) return failure(429, "Too many reports in one minute. Wait a minute and try again.")

  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS)
  try {
    return Response.json(await askModel(report, key, timeout.signal))
  } catch (error) {
    // Other messages can quote the report, so only their kind is logged. The caller gets neither.
    const cause = error instanceof ServiceError ? error.message : error instanceof Error ? error.name : "Unknown error"
    console.error("Reading a report failed:", cause)
    if (timeout.signal.aborted) return failure(504, "The reading service took too long to answer.")
    // The service allows 25 requests a minute for one key, shared by everyone who uses this app.
    if (error instanceof ServiceError && error.status === 429)
      return failure(429, "The reading service is busy. Wait a minute and try again.")
    return failure(502, "The reading service could not read this report.")
  } finally {
    clearTimeout(timer)
  }
}

const failure = (status: number, error: string) => Response.json({ error }, { status })

async function reportFrom(request: Request): Promise<string | null> {
  const body: unknown = await request.json().catch(() => null)
  if (typeof body !== "object" || body === null || !("report" in body) || typeof body.report !== "string") return null
  const report = body.report.trim()
  return report.length > 0 && report.length <= MAX_REPORT_LENGTH ? report : null
}

function isOverLimit(caller: string): boolean {
  const oldest = Date.now() - WINDOW_MS
  for (const [address, times] of recentRequests) if (times[times.length - 1] <= oldest) recentRequests.delete(address)
  const recent = (recentRequests.get(caller) ?? []).filter((time) => time > oldest)
  if (recent.length >= REQUESTS_PER_WINDOW) return true
  recentRequests.set(caller, [...recent, Date.now()])
  return false
}

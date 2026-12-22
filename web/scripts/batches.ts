import { ServiceError } from "../src/report/extract.ts"

// The service allows 25 requests a minute for one key. Both paces make 20.
export const TEXTS = { atOnce: 5, everyMs: 15_000 }
/** A picture takes two requests, and the service refuses pictures that are sent at the same time. */
export const PICTURES = { atOnce: 1, everyMs: 6_000 }
const ATTEMPTS = 3
const TIMEOUT_MS = 30_000

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function serviceKey(): string {
  const key = process.env.ADAPTION_API_KEY
  if (!key) throw new Error("Put ADAPTION_API_KEY in the .env file first.")
  return key
}

/**
 * Asks the service about every item, slowly enough for its limit. A reply that is not JSON is the
 * model's mistake and gives null. Anything else is the service failing, which says nothing about
 * the model, so it is tried again and then stops the run.
 */
export async function askAll<Item, Reply>(
  items: Item[],
  { atOnce, everyMs }: typeof TEXTS,
  ask: (item: Item, signal: AbortSignal) => Promise<Reply>,
): Promise<{ item: Item; reply: Reply | null }[]> {
  const askOne = async (item: Item) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await ask(item, AbortSignal.timeout(TIMEOUT_MS))
      } catch (error) {
        if (error instanceof SyntaxError) return null
        if (attempt === ATTEMPTS) throw error
        await wait(error instanceof ServiceError && error.status === 429 ? 60_000 : 1000 * attempt)
      }
    }
  }
  const answers: { item: Item; reply: Reply | null }[] = []
  for (let i = 0; i < items.length; i += atOnce) {
    const batch = items.slice(i, i + atOnce)
    const pause = wait(everyMs)
    const replies = await Promise.all(batch.map(askOne))
    batch.forEach((item, k) => answers.push({ item, reply: replies[k] }))
    console.log(`${answers.length} of ${items.length} read`)
    if (answers.length < items.length) await pause
  }
  return answers
}

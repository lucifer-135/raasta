// Prints each labelled news sentence in a made-up newspaper page and photographs the page on a table in 3D,
// once held close to the story and once from further away. The pictures look like phone photos of a paper,
// but they are not real ones, and the test page says so.
// Run from the web folder: node scripts/photos/make-photos.ts
// It needs Windows, because the small print is set in its Nirmala UI font.
// With "sample" at the end it makes the sample photo of the report box instead.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { chromium, type Page } from "@playwright/test"
import { MAX_PHOTO_LENGTH } from "../../src/report/extract.ts"
import { fitWithin } from "../../src/report/photoFile.ts"
import { samplePhoto } from "../../src/report/savedExamples.ts"

const ORIGIN = "http://photos.localhost"
const web = new URL("../../", import.meta.url)
const folder = new URL("../data/raw/photos/", web)
// The size at which the app sends a photo.
const [width, height] = fitWithin(3000, 4000)

const STUDIOS = 3 // pages printed and photographed at the same time
const HEADLINES = [
  ["बारिश ने बढ़ाई मुश्किल", "देर तक रेंगते रहे वाहन, लोग हुए परेशान"],
  ["झमाझम बारिश, थमी रफ्तार", "घर लौटने वालों को करना पड़ा लंबा इंतजार"],
  ["तेज बारिश में खुली पोल", "हर साल के वादे इस बार भी अधूरे"],
  ["बारिश से बेहाल शहर", "दुकानदार और राहगीर दोनों परेशान"],
]
const PAPERS = ["#e6e2d8", "#e2dbca", "#eae7e0", "#ddd5c2"]
const COLOURS = ["#8f2d27", "#1f3f6b", "#2b2826", "#7a2350"]
const TABLES = ["wood", "stone", "dark", "cloth"]
const LAMPS = ["#fff1dc", "#f4f6ff", "#ffe2b8", "#ffffff"] // daylight, tube light, bulb, flash

const browser = await chromium.launch({ args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] })
const context = await browser.newContext()
await context.route(`${ORIGIN}/**`, (route) =>
  route.fulfill({ path: fileURLToPath(new URL(`.${new URL(route.request().url()).pathname}`, web)) }),
)

type Studio = { newspaper: Page; table: Page }

async function openStudio(): Promise<Studio> {
  const newspaper = await context.newPage()
  await newspaper.setViewportSize({ width: 1800, height: 2400 })
  await newspaper.goto(`${ORIGIN}/scripts/photos/newspaper.html`)
  const table = await context.newPage()
  await table.goto(`${ORIGIN}/scripts/photos/table.html`)
  return { newspaper, table }
}

async function print({ newspaper }: Studio, content: object): Promise<string> {
  await newspaper.evaluate((page) => (window as any).compose(page), content)
  const picture = await newspaper.locator("body").screenshot({ type: "png" })
  return `data:image/png;base64,${picture.toString("base64")}`
}

/** Lays the printed page on the table and photographs it. */
async function photograph({ table }: Studio, printed: string, look: object): Promise<Buffer> {
  const photo: string = await table.evaluate(
    ([page, look]) => (window as any).shoot(page, look),
    [printed, { width, height, largest: MAX_PHOTO_LENGTH - "data:image/jpeg;base64,".length, ...look }] as const,
  )
  return Buffer.from(photo, "base64")
}

async function makeTestPhotos(studio: Studio, i: number, { id, text }: { id: string; text: string }): Promise<void> {
  // The numbers follow the order of the sentences, so every run makes the same pictures.
  const between = (least: number, most: number, step: number) => least + ((i * step + 13) % 100) * ((most - least) / 100)
  const [headline, deck] = HEADLINES[i % HEADLINES.length]
  const printed = await print(studio, {
    text,
    headline,
    deck,
    body: between(27, 33, 37),
    paper: PAPERS[(i * 3) % PAPERS.length],
    colour: COLOURS[(i * 7 + 1) % COLOURS.length],
    seed: i + 1,
  })
  const look = {
    seed: i + 1,
    table: TABLES[(i * 3 + 1) % TABLES.length],
    tableTurn: between(-0.5, 0.5, 47),
    side: i % 2 ? 1 : -1,
    flat: between(0.95, 1.4, 23),
    phase: between(0, 6, 31),
    foldX: between(-0.45, 0.45, 67),
    foldY: between(-0.35, 0.25, 41),
    lamp: LAMPS[(i * 5 + 2) % LAMPS.length],
    bright: between(2.6, 3.8, 59),
    ambient: between(1.3, 2.3, 17),
    from: between(0.3, 5.8, 53),
    handX: between(-2.4, 2.4, 71),
    handY: between(-1.5, -0.9, 19),
    leanX: between(-0.4, 0.4, 61),
    leanY: between(-0.75, -0.15, 83),
    roll: between(-0.12, 0.12, 73),
    exposure: between(1, 1.25, 79),
    blur: between(0.2, 1, 27),
    grain: between(8, 26, 49),
    quality: between(0.6, 0.85, 11),
  }
  const close = { lookX: between(-0.03, 0.03, 29), lookY: between(0.2, 0.34, 43), distance: between(1.6, 1.95, 37) }
  const wholePage = { lookX: between(-0.1, 0.1, 29), lookY: between(0.02, 0.16, 43), distance: between(2.5, 2.95, 37) }
  writeFileSync(new URL(`${id}.jpg`, folder), await photograph(studio, printed, { ...look, ...close }))
  writeFileSync(new URL(`${id}-page.jpg`, folder), await photograph(studio, printed, { ...look, ...wholePage }))
}

/** A cutting with one story, folded once, so that its whole text is the text saved with it. */
async function makeSample(studio: Studio): Promise<void> {
  const [headline, text] = samplePhoto.report.split("\n")
  const content = { text, headline, deck: "", body: 44, paper: PAPERS[1], colour: COLOURS[0], seed: 21, cutting: true }
  const photo = await photograph(studio, await print(studio, content), {
    seed: 21,
    table: "wood",
    tableTurn: 1.35,
    side: 1,
    flat: 1.35,
    phase: 2.1,
    foldX: 9, // off the paper
    foldY: -0.08,
    lamp: LAMPS[0],
    bright: 3.3,
    ambient: 1.6,
    from: 2.2,
    handX: 9, // out of the light
    handY: 9,
    lookX: 0,
    lookY: 0,
    leanX: 0.14,
    leanY: -0.42,
    distance: 2.2,
    roll: 0.09,
    exposure: 1.08,
    blur: 0.2,
    grain: 9,
    quality: 0.72,
  })
  writeFileSync(new URL(`public/${samplePhoto.file}`, web), photo)
}

if (process.argv[2] === "sample") {
  await makeSample(await openStudio())
} else {
  mkdirSync(folder, { recursive: true })
  const sentences: { id: string; text: string }[] = JSON.parse(
    readFileSync(new URL("../data/raw/hindi_test.json", web), "utf8"),
  )
  const waiting = [...sentences.entries()]
  const work = async () => {
    const studio = await openStudio()
    for (let next = waiting.shift(); next; next = waiting.shift()) await makeTestPhotos(studio, ...next)
  }
  await Promise.all(Array.from({ length: STUDIOS }, work))
}
await browser.close()

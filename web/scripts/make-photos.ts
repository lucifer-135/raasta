// Makes a picture of each labelled news sentence, as a phone would photograph it in a newspaper or
// on a screen: tilted, unevenly lit, a little blurred and saved as a JPEG.
// Run from the web folder: node scripts/make-photos.ts
import { mkdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { chromium } from "@playwright/test"

const root = new URL("../../", import.meta.url)
const folder = new URL("data/raw/photos/", root)
const sentences: { id: string; text: string }[] = JSON.parse(readFileSync(new URL("data/raw/hindi_test.json", root), "utf8"))

const FONTS = ["Nirmala UI", "Mangal", "Kokila", "Aparajita", "Utsaah"]
const PAPERS = ["#e9e3d3", "#f4f2ec", "#dcd8cc", "#111417"] // newsprint, office paper, old paper, a phone at night

mkdirSync(folder, { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
for (const [i, { id, text }] of sentences.entries()) {
  // The numbers follow the order of the sentences, so every run makes the same pictures.
  const between = (least: number, most: number, step: number) => least + ((i * step) % 100) * ((most - least) / 100)
  const paper = PAPERS[i % PAPERS.length]
  const look = {
    font: FONTS[i % FONTS.length],
    paper,
    ink: paper === "#111417" ? "#d9dde0" : "#26221f",
    size: between(22, 40, 37),
    turn: between(-5, 5, 61),
    lean: between(-7, 7, 43),
    blur: between(0, 1.4, 29),
    shade: between(0.15, 0.55, 71),
    from: between(0, 360, 53),
  }
  await page.setContent("<body><main><p></p></main></body>")
  await page.evaluate(
    ({ text, look }) => {
      document.body.style.cssText = "margin:0;height:700px;display:grid;place-items:center;overflow:hidden;background:#5b5148"
      const sheet = document.querySelector("main")!
      sheet.style.cssText =
        `position:relative;width:700px;padding:44px 48px;background:${look.paper};` +
        `transform:perspective(1400px) rotateY(${look.lean}deg) rotate(${look.turn}deg);filter:blur(${look.blur}px)`
      const line = document.querySelector("p")!
      line.textContent = text
      line.style.cssText = `margin:0;color:${look.ink};font:${look.size}px/1.5 "${look.font}","Nirmala UI";text-align:justify`
      const light = document.createElement("div")
      light.style.cssText =
        `position:fixed;inset:0;background:linear-gradient(${look.from}deg,rgb(0 0 0 / ${look.shade}),transparent 70%)`
      document.body.append(light)
    },
    { text, look },
  )
  await page.screenshot({ path: fileURLToPath(new URL(`${id}.jpg`, folder)), type: "jpeg", quality: 45 })
}
await browser.close()
console.log(`${sentences.length} pictures in data/raw/photos`)

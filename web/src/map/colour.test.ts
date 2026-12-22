import { expect, test } from "vitest"
import { drawnColour } from "./colour"
import { PALETTE } from "./style"

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

test("a colour reaches the shader as written, not darkened to linear light", () => {
  const [r, g, b] = channels("#1f4fbf")
  const drawn = drawnColour("#1f4fbf")
  expect(drawn.r).toBeCloseTo(r)
  expect(drawn.g).toBeCloseTo(g)
  expect(drawn.b).toBeCloseTo(b)
})

function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = channels(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

test("text colours are readable on their backgrounds", () => {
  const pairs = [
    ...[PALETTE.ink, PALETTE.closedText, PALETTE.slowedText].map((text) => [text, PALETTE.paper]),
    ...[PALETTE.text, PALETTE.muted, PALETTE.closedLight, PALETTE.slowed, PALETTE.planned, PALETTE.traffic].flatMap(
      (text) => [PALETTE.frame, PALETTE.panel, PALETTE.raised].map((ground) => [text, ground]),
    ),
    [PALETTE.ink, PALETTE.traffic],
    ["#ffffff", PALETTE.closedText],
    ["#ffffff", PALETTE.fixed],
  ]
  const faint = pairs.filter(([text, ground]) => contrast(text, ground) < 4.5)
  expect(faint).toEqual([])
})

test("roads that matter stand out from the ground", () => {
  for (const line of [PALETTE.traffic, PALETTE.closed, PALETTE.slowed, PALETTE.rail]) {
    expect(contrast(line, PALETTE.ground)).toBeGreaterThanOrEqual(3)
  }
})

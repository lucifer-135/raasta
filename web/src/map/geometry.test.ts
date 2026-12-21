import { MercatorCoordinate } from "maplibre-gl"
import { expect, test } from "vitest"
import { ORIGIN, subdivide, toLngLat, toScene } from "./geometry"

test("toLngLat inverts the pipeline's projection", () => {
  const [lng, lat] = toLngLat(1251.18, -865.8)
  expect(lng).toBeCloseTo(80.3326, 5)
  expect(lat).toBeCloseTo(26.4522, 5)
})

test("toScene matches MapLibre within 1 m at the corner of the study box", () => {
  const origin = MercatorCoordinate.fromLngLat([ORIGIN.lng, ORIGIN.lat])
  const metre = origin.meterInMercatorCoordinateUnits()
  for (const [east, north] of [
    [-9930, -8881],
    [9930, 8880],
  ]) {
    const corner = MercatorCoordinate.fromLngLat(toLngLat(east, north))
    const [x, y] = toScene(east, north)
    expect(Math.abs(x - (corner.x - origin.x) / metre)).toBeLessThan(1)
    expect(Math.abs(y + (corner.y - origin.y) / metre)).toBeLessThan(1)
  }
})

test("subdivide keeps every point and leaves no gap longer than the step", () => {
  const path = subdivide([0, 0, 100, 0, 100, 10], 30)
  expect(path).toEqual([0, 0, 25, 0, 50, 0, 75, 0, 100, 0, 100, 10])
})

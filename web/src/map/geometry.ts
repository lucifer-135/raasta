// The pipeline projects with fixed metres per degree around this origin (pipeline/raasta/network.py).
export const ORIGIN = { lng: 80.32, lat: 26.46 } as const
const METRES_PER_DEGREE_LAT = 111_000
const METRES_PER_DEGREE_LNG = 99_300
const EARTH_CIRCUMFERENCE_M = 2 * Math.PI * 6_371_008.8

export function toLngLat(east: number, north: number): [number, number] {
  return [ORIGIN.lng + east / METRES_PER_DEGREE_LNG, ORIGIN.lat + north / METRES_PER_DEGREE_LAT]
}

/** The inverse of toLngLat. */
export function toMetres(lng: number, lat: number): [number, number] {
  return [(lng - ORIGIN.lng) * METRES_PER_DEGREE_LNG, (lat - ORIGIN.lat) * METRES_PER_DEGREE_LAT]
}

const mercatorX = (lng: number) => (180 + lng) / 360
const mercatorY = (lat: number) =>
  (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360

/** The origin in MapLibre's Mercator units, where the 3D scene is anchored. */
export const ORIGIN_MERCATOR = { x: mercatorX(ORIGIN.lng), y: mercatorY(ORIGIN.lat) } as const

/** Mercator units per metre at the origin, the scale of the 3D scene. */
export const MERCATOR_PER_METRE = 1 / (EARTH_CIRCUMFERENCE_M * Math.cos((ORIGIN.lat * Math.PI) / 180))

/**
 * Scene metres east and north of the origin in MapLibre's Mercator space. The pipeline's flat
 * projection and Mercator drift apart by tens of metres at the edge of the city, so this goes
 * through longitude and latitude instead of using the pipeline's metres directly.
 */
export function toScene(east: number, north: number): [number, number] {
  const [lng, lat] = toLngLat(east, north)
  return [
    (mercatorX(lng) - ORIGIN_MERCATOR.x) / MERCATOR_PER_METRE,
    -(mercatorY(lat) - ORIGIN_MERCATOR.y) / MERCATOR_PER_METRE,
  ]
}

/** A flat list of pipeline metres as a flat list of scene metres. */
export function pathToScene(path: number[]): number[] {
  const points: number[] = []
  for (let i = 0; i < path.length; i += 2) points.push(...toScene(path[i], path[i + 1]))
  return points
}

/** Adds evenly spaced points so that no gap is longer than the step, for lines laid over hills. */
export function subdivide(path: number[], step: number): number[] {
  const points = path.slice(0, 2)
  for (let i = 2; i < path.length; i += 2) {
    const [x0, y0, x1, y1] = path.slice(i - 2, i + 2)
    const pieces = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step))
    for (let k = 1; k <= pieces; k++) points.push(x0 + ((x1 - x0) * k) / pieces, y0 + ((y1 - y0) * k) / pieces)
  }
  return points
}

/** The middle of the longest of these paths. */
export function middlePoint(paths: number[][]): [number, number] {
  const longest = paths.reduce((a, b) => (b.length > a.length ? b : a))
  const last = longest.length / 2 - 1
  const [before, after] = [2 * Math.floor(last / 2), 2 * Math.ceil(last / 2)]
  return [(longest[before] + longest[after]) / 2, (longest[before + 1] + longest[after + 1]) / 2]
}

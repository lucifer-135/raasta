import { BufferAttribute, BufferGeometry, Mesh, Sphere, Vector3, type Material, type Object3D } from "three"

export const TILE_M = 2500
// A little more than the highest hill. It is not taken from hills.ts, which uses this file itself.
export const HIGHEST_M = 2000
// The shaders widen lines by a few pixels, which is this much ground when the map is zoomed out.
const LINE_MARGIN_M = 150

/**
 * One mesh per square of the map, all sharing the vertices of `geometry`. Three.js then skips the
 * squares out of view, which is most of the city at the zoom the map starts at. `toScene` gives the
 * place of a vertex when its position is not in scene metres.
 */
export function tiled(
  geometry: BufferGeometry,
  material: Material,
  renderOrder: number,
  toScene: (x: number, y: number) => [number, number] = (x, y) => [x, y],
): Mesh[] {
  const position = geometry.attributes.position
  const index = geometry.index?.array ?? []
  const tiles = new Map<string, number[]>()
  for (let i = 0; i < index.length; i += 3) {
    const [x, y] = toScene(position.getX(index[i]), position.getY(index[i]))
    const key = `${Math.floor(x / TILE_M)},${Math.floor(y / TILE_M)}`
    let tile = tiles.get(key)
    if (!tile) tiles.set(key, (tile = []))
    tile.push(index[i], index[i + 1], index[i + 2])
  }

  return [...tiles.values()].map((vertices) => {
    const part = new BufferGeometry()
    for (const [name, attribute] of Object.entries(geometry.attributes)) part.setAttribute(name, attribute)
    part.setIndex(new BufferAttribute(Uint32Array.from(vertices), 1))
    part.boundingSphere = limits(vertices.map((v) => toScene(position.getX(v), position.getY(v))))
    const mesh = new Mesh(part, material)
    mesh.renderOrder = renderOrder
    return mesh
  })
}

/** Takes the tiles out of their parent and frees them. The material belongs to the caller. */
export function disposeTiles(parent: Object3D): void {
  for (const mesh of parent.children) if (mesh instanceof Mesh) mesh.geometry.dispose()
  parent.clear()
}

/** A sphere around these places from the flat ground up to the top of the highest hill. */
function limits(places: [number, number][]): Sphere {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of places) {
    west = Math.min(west, x)
    east = Math.max(east, x)
    south = Math.min(south, y)
    north = Math.max(north, y)
  }
  const radius = Math.hypot((east - west) / 2, (north - south) / 2, HIGHEST_M / 2) + LINE_MARGIN_M
  return new Sphere(new Vector3((west + east) / 2, (south + north) / 2, HIGHEST_M / 2), radius)
}

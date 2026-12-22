import {
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Object3D,
  ShaderMaterial,
  Sphere,
  Vector3,
  type Camera,
  type IUniform,
} from "three"
import { boxes } from "./boxes"
import { drawnColour } from "./colour"
import { toScene } from "./geometry"
import { GROUND_GLSL, HAZE_GLSL, RELIEF_GLSL, reliefUniforms, type SharedUniforms } from "./hills"
import { DETAILS_FROM_M, HouseDetails } from "./houseDetails"
import { LAND_GLSL, type Land } from "./land"
import { PALETTE } from "./style"
import { HIGHEST_M, TILE_M } from "./tiles"

export const BYTES_PER_BLOCK = 8
const LEAST_DETAIL = 0.12

// The last blocks a tile draws are still growing. Past 1 even the smallest have reached their full height.
const GROWING = 0.125

/** The share of its blocks a tile draws when one screen pixel covers this many metres there. */
export const detailAt = (metresPerPixel: number) =>
  Math.min(1 + GROWING, Math.max(LEAST_DETAIL, 1.25 / (1 + (metresPerPixel / 7) ** 1.5)))

/** Buildings are a pixel or two tall from afar, so they are drawn taller until the map is close. */
const tallerAt = (metresPerPixel: number) => 1 + 0.75 * metresPerPixel ** 0.9

/** Reads buildings.bin into one set of boxes per square of the map, the biggest buildings first. */
export function blockTiles(file: ArrayBuffer): InstancedBufferGeometry[] {
  if (file.byteLength % BYTES_PER_BLOCK !== 0) throw new Error("buildings.bin is incomplete.")
  const view = new DataView(file)
  const tiles = new Map<string, { x: number; y: number; size: [number, number, number] }[]>()
  for (let at = 0; at < file.byteLength; at += BYTES_PER_BLOCK) {
    const [x, y] = toScene(view.getInt16(at, true), view.getInt16(at + 2, true))
    const key = `${Math.floor(x / TILE_M)},${Math.floor(y / TILE_M)}`
    const block = { x, y, size: [view.getUint8(at + 4), view.getUint8(at + 5), view.getUint8(at + 6)] as [number, number, number] }
    const tile = tiles.get(key)
    if (tile) tile.push(block)
    else tiles.set(key, [block])
  }

  const { position, normal, index } = boxes([{ from: [-0.5, -0.5, 0], to: [0.5, 0.5, 1] }])
  return [...tiles.values()].map((blocks) => {
    blocks.sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1])
    const at = new Float32Array(blocks.length * 2)
    const size = new Uint8Array(blocks.length * 4)
    blocks.forEach((block, i) => {
      at.set([block.x, block.y], 2 * i)
      size.set([...block.size, Math.floor((255 * i) / blocks.length)], 4 * i)
    })
    const geometry = new InstancedBufferGeometry()
    geometry.setAttribute("position", position)
    geometry.setAttribute("normal", normal)
    geometry.setIndex(index)
    geometry.setAttribute("aAt", new InstancedBufferAttribute(at, 2))
    geometry.setAttribute("aSize", new InstancedBufferAttribute(size, 4))
    geometry.instanceCount = blocks.length
    const xs = blocks.map((block) => block.x)
    const ys = blocks.map((block) => block.y)
    const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    geometry.boundingSphere = new Sphere(
      new Vector3((west + east) / 2, (south + north) / 2, HIGHEST_M / 2),
      Math.hypot((east - west) / 2, (north - south) / 2, HIGHEST_M / 2) + 50,
    )
    return geometry
  })
}

/** Vertex code that reads one building: `readBlock()` gives its turn, height and share of growth. */
const BLOCK_GLSL = /* glsl */ `
  ${GROUND_GLSL}
  attribute vec2 aAt;
  attribute vec4 aSize; // side in metres, height in half metres, quarter turn, place in the order of size
  uniform float uTaller;
  uniform float uDetail;
  struct Block { mat2 turned; float tall; float grown; float ground; float seed; };
  Block readBlock() {
    Block block;
    float turn = aSize.z / 256.0 * 1.5707963;
    block.turned = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
    block.seed = fract(sin(dot(aAt, vec2(12.9898, 78.233))) * 43758.5453);
    // The last blocks a tile draws are still growing, so none of them appears all at once.
    block.grown = clamp((uDetail - aSize.w / 255.0) / ${GROWING}, 0.0, 1.0);
    // Neighbours often have the same height. Where they overlap, roofs at one level would flicker.
    block.tall = (aSize.y * 0.5 + block.seed * 0.4) * block.grown;
    block.ground = groundHeight(aAt);
    return block;
  }
`

const vertexShader = /* glsl */ `
  ${BLOCK_GLSL}
  ${LAND_GLSL}
  varying vec3 vNormal;
  varying vec3 vRoof;
  varying vec3 vMetres; // along the wall, up the wall, height of the building
  varying float vSeed;
  varying float vMinutes;
  varying float vLamps;
  varying float vLit;
  void main() {
    Block block = readBlock();
    vec2 at = aAt + block.turned * position.xy * aSize.x;
    // The foot follows the slope, so that no corner hangs in the air.
    float foot = groundHeight(at);
    vNormal = vec3(block.turned * normal.xy, normal.z);
    vRoof = vec3(position.xy, 0.5) * aSize.x;
    vMetres = vec3((abs(normal.x) > 0.5 ? position.y : position.x) * aSize.x, position.z * aSize.y * 0.5, aSize.y * 0.5);
    vSeed = block.seed;
    vLit = 1.0;
    vMinutes = foot / uRelief / uMetresPerMinute;
    vLamps = land(aAt).b;
    gl_Position = place(vec3(at, foot + position.z * block.tall * uTaller), 0.0);
  }
`

const fragmentShader = /* glsl */ `
  ${HAZE_GLSL}
  ${RELIEF_GLSL}
  uniform vec3 uWall;
  uniform vec3 uRoof;
  uniform vec3 uLit;
  uniform vec3 uCool;
  uniform float uPixel;
  varying vec3 vNormal;
  varying vec3 vRoof; // metres from the middle of the roof, and half its side
  varying vec3 vMetres;
  varying float vSeed;
  varying float vLamps;
  varying float vLit;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1)) + vSeed * 97.0) * 43758.5453); }
  // Painted plaster under the night: ochre, rose, pale green or bare cement.
  vec3 plaster() {
    float pick = fract(vSeed * 5.7);
    vec3 paint = vec3(0.13, 0.2, 0.24);
    if (pick < 0.3) paint = vec3(0.24, 0.17, 0.11);
    else if (pick < 0.5) paint = vec3(0.22, 0.12, 0.15);
    else if (pick < 0.7) paint = vec3(0.08, 0.2, 0.17);
    return mix(uWall, paint, 0.55);
  }
  void main() {
    vec3 normal = normalize(vNormal);
    float moon = max(dot(normal, normalize(vec3(-0.62, 0.42, 0.66))), 0.0);
    float close = 1.0 - smoothstep(1.0, 3.0, uPixel);
    vec3 colour;
    if (normal.z > 0.5) {
      // Roofs carry the colour of the ground, or the city would hide it.
      vec3 slab = mix(uWall, uRoof, 0.35 + 0.65 * vSeed);
      if (close > 0.0 && fract(vSeed * 9.1) > 0.55) slab = mix(slab, slab * vec3(1.25, 1.0, 0.86), close * 0.8);
      colour = relief(slab, vMinutes, 0.75 + 0.35 * vSeed);
      if (close > 0.0) {
        if (vLit < 0.5) colour *= 0.45; // black water tanks
        // The moon catches the parapet, and the roof behind it lies in its shadow.
        float from = vRoof.z - max(abs(vRoof.x), abs(vRoof.y));
        float parapet = 1.0 - smoothstep(0.6, 0.8 + 0.4 * uPixel, from);
        colour *= 1.0 + close * (0.75 * parapet - 0.3 * (1.0 - parapet) * (1.0 - smoothstep(0.6, 2.6, from)));
      }
    } else {
      colour = relief(close > 0.0 ? mix(uWall, plaster(), close) : uWall, vMinutes, 0.55 + 0.7 * moon);
      if (vLit < 0.5) colour = uWall * 0.3;
      // Street light climbs the lower part of a wall.
      colour += uLit * vLamps * 0.3 * exp(-vMetres.y / 2.5);
      vec2 cell = vec2(vMetres.x / 3.4, vMetres.y / 3.0);
      vec2 in_cell = fract(cell);
      // Windows too small to see become an even glow. Drawn one by one they would flicker.
      float seen = 1.0 - smoothstep(0.25, 0.7, max(fwidth(cell.x), fwidth(cell.y)));
      float lit = step(0.66, hash(floor(cell)));
      float frame = smoothstep(0.16, 0.26, in_cell.x) * smoothstep(0.84, 0.74, in_cell.x)
        * smoothstep(0.24, 0.34, in_cell.y) * smoothstep(0.86, 0.76, in_cell.y);
      vec3 lamp = mix(uLit, uCool, step(0.8, hash(floor(cell) + 7.0)));
      float glow = mix(0.12 + 0.2 * vSeed, lit * frame * (0.55 + 0.45 * hash(floor(cell) + 3.0)), seen);
      if (close > 0.0) {
        // A dark window still shows a little sky.
        colour = mix(colour, uCool * 0.16, frame * (1.0 - lit) * seen * 0.7);
        // Balcony slabs between the floors.
        colour *= 1.0 + 0.4 * seen * smoothstep(0.08, 0.0, in_cell.y) * step(1.0, cell.y);
        // Shops are open where many people live: a bright front with a coloured board over it.
        float shop = step(0.62, fract(vSeed * 3.3 + normal.x * 0.29 + normal.y * 0.13)) * step(0.3, vLamps) * step(vMetres.y, 3.0);
        if (shop * seen > 0.0) {
          float bay = floor(vMetres.x / 4.2);
          float open = step(0.35, hash(vec2(bay, 5.0)));
          float door = smoothstep(0.06, 0.12, fract(vMetres.x / 4.2)) * smoothstep(0.94, 0.88, fract(vMetres.x / 4.2));
          vec3 bright = 0.5 + 0.5 * cos(6.2832 * (hash(vec2(bay, 9.0)) + vec3(0.0, 0.33, 0.67)));
          vec3 board = mix(vec3(0.85, 0.72, 0.5), bright, 0.6);
          vec3 front = vMetres.y > 2.3 ? board * 0.62 : mix(uWall * 0.7, uLit * (0.95 - 0.12 * vMetres.y), open);
          colour = mix(colour, front, door * seen);
          glow *= 1.0 - seen;
        }
      }
      colour += lamp * glow * vLit;
    }
    gl_FragColor = vec4(hazed(colour), 1.0);
  }
`

/** The buildings of the city as boxes with lit windows. They stand on the raised ground. */
export class Buildings {
  readonly mesh = new Object3D()
  private readonly material: ShaderMaterial
  private readonly detail: IUniform = { value: 1 }
  private readonly taller: IUniform = { value: 1 }
  private readonly details: HouseDetails

  constructor(file: ArrayBuffer, shared: SharedUniforms, land: Land) {
    this.material = new ShaderMaterial({
      uniforms: {
        ...shared,
        ...land.uniforms,
        ...reliefUniforms(),
        uTaller: this.taller,
        uDetail: this.detail,
        uWall: { value: drawnColour(PALETTE.wall) },
        uRoof: { value: drawnColour(PALETTE.roof) },
        uLit: { value: drawnColour(PALETTE.home) },
        uCool: { value: drawnColour(PALETTE.glint) },
      },
      vertexShader,
      fragmentShader,
    })
    /** Sets how much of a tile to draw by its distance from the camera, compared with the middle of the view. */
    const prepare = (tile: InstancedBufferGeometry, camera: Camera) => {
      const p = camera.projectionMatrix.elements
      const { x, y } = tile.boundingSphere!.center
      const w = p[3] * x + p[7] * y + p[15]
      const metresPerPixel = (shared.uPixel.value * Math.max(w, 0)) / shared.uCentreW.value
      this.detail.value = detailAt(metresPerPixel)
      return metresPerPixel
    }
    const tiles = blockTiles(file)
    for (const geometry of tiles) {
      const mesh = new Mesh(geometry, this.material)
      const total = geometry.instanceCount
      mesh.onBeforeRender = (_renderer, _scene, camera) => {
        prepare(geometry, camera)
        geometry.instanceCount = Math.min(total, Math.ceil(total * this.detail.value))
        this.material.uniformsNeedUpdate = true
      }
      this.mesh.add(mesh)
    }
    this.details = new HouseDetails(tiles, BLOCK_GLSL, fragmentShader, this.material.uniforms, prepare)
    this.mesh.add(this.details.mesh)
  }

  setPixel(metresPerPixel: number): void {
    this.taller.value = tallerAt(metresPerPixel)
    this.details.mesh.visible = metresPerPixel < DETAILS_FROM_M
  }

  dispose(): void {
    this.details.dispose()
    for (const mesh of this.mesh.children) if (mesh instanceof Mesh) mesh.geometry.dispose()
    this.mesh.clear()
    this.material.dispose()
  }
}

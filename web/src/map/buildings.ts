import { InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, Mesh, Object3D, ShaderMaterial, Sphere, Vector3, type IUniform } from "three"
import { drawnColour } from "./colour"
import { toScene } from "./geometry"
import { GROUND_GLSL, HAZE_GLSL, RELIEF_GLSL, reliefUniforms, type SharedUniforms } from "./hills"
import { LAND_GLSL, type Land } from "./land"
import { PALETTE } from "./style"
import { HIGHEST_M, TILE_M } from "./tiles"

export const BYTES_PER_BLOCK = 8
const LEAST_DETAIL = 0.12

/** The share of its blocks a tile draws when one screen pixel covers this many metres there. */
export const detailAt = (metresPerPixel: number) =>
  Math.min(1, Math.max(LEAST_DETAIL, 1.25 / (1 + (metresPerPixel / 7) ** 1.5)))

/** Buildings are a pixel or two tall from afar, so they are drawn taller until the map is close. */
const tallerAt = (metresPerPixel: number) => 1 + 0.75 * metresPerPixel ** 0.9

// A box one metre wide and high without its floor: position, then the direction the face looks in.
const WALLS = [
  [0.5, -0.5, 0.5, 0.5, 1, 0],
  [-0.5, 0.5, -0.5, -0.5, -1, 0],
  [0.5, 0.5, -0.5, 0.5, 0, 1],
  [-0.5, -0.5, 0.5, -0.5, 0, -1],
] as const

function box(): { position: BufferAttribute; normal: BufferAttribute; index: BufferAttribute } {
  const position: number[] = []
  const normal: number[] = []
  const index: number[] = []
  const face = (corners: number[], [x, y, z]: [number, number, number]) => {
    const v = position.length / 3
    position.push(...corners)
    normal.push(x, y, z, x, y, z, x, y, z, x, y, z)
    index.push(v, v + 1, v + 2, v, v + 2, v + 3)
  }
  for (const [x0, y0, x1, y1, nx, ny] of WALLS) face([x0, y0, 0, x1, y1, 0, x1, y1, 1, x0, y0, 1], [nx, ny, 0])
  face([-0.5, -0.5, 1, 0.5, -0.5, 1, 0.5, 0.5, 1, -0.5, 0.5, 1], [0, 0, 1])
  return {
    position: new BufferAttribute(new Float32Array(position), 3),
    normal: new BufferAttribute(new Float32Array(normal), 3),
    index: new BufferAttribute(new Uint16Array(index), 1),
  }
}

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

  const { position, normal, index } = box()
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

const vertexShader = /* glsl */ `
  ${GROUND_GLSL}
  ${LAND_GLSL}
  attribute vec2 aAt;
  attribute vec4 aSize; // side in metres, height in half metres, quarter turn, place in the order of size
  uniform float uTaller;
  uniform float uDetail;
  varying vec3 vNormal;
  varying vec3 vRoof;
  varying vec3 vMetres; // along the wall, up the wall, height of the building
  varying float vSeed;
  varying float vMinutes;
  varying float vLamps;
  void main() {
    // The last blocks a tile draws are still growing, so none of them appears all at once.
    float grown = clamp((uDetail - aSize.w / 255.0) * 8.0, 0.0, 1.0);
    float turn = aSize.z / 256.0 * 1.5707963;
    mat2 turned = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
    vec2 at = aAt + turned * position.xy * aSize.x;
    float ground = groundHeight(at);
    float tall = aSize.y * 0.5;
    vNormal = vec3(turned * normal.xy, normal.z);
    vRoof = vec3(position.xy, 0.5) * aSize.x;
    vMetres = vec3((abs(normal.x) > 0.5 ? position.y : position.x) * aSize.x, position.z * tall, tall);
    vSeed = fract(sin(dot(aAt, vec2(12.9898, 78.233))) * 43758.5453);
    vMinutes = ground / uRelief / uMetresPerMinute;
    vLamps = land(aAt).b;
    gl_Position = place(vec3(at, ground + position.z * tall * uTaller * grown), 0.0);
  }
`

const fragmentShader = /* glsl */ `
  ${HAZE_GLSL}
  ${RELIEF_GLSL}
  uniform vec3 uWall;
  uniform vec3 uRoof;
  uniform vec3 uLit;
  uniform vec3 uCool;
  uniform float uTaller;
  uniform float uPixel;
  varying vec3 vNormal;
  varying vec3 vRoof; // metres from the middle of the roof, and half its side
  varying vec3 vMetres;
  varying float vSeed;
  varying float vLamps;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1)) + vSeed * 97.0) * 43758.5453); }
  void main() {
    vec3 normal = normalize(vNormal);
    float moon = max(dot(normal, normalize(vec3(-0.62, 0.42, 0.66))), 0.0);
    vec3 colour;
    if (normal.z > 0.5) {
      // Roofs carry the colour of the ground, or the city would hide it.
      colour = relief(mix(uWall, uRoof, 0.35 + 0.65 * vSeed), vMinutes, 0.75 + 0.35 * vSeed);
      // The moon catches the parapet.
      float from = vRoof.z - max(abs(vRoof.x), abs(vRoof.y));
      float parapet = 1.0 - smoothstep(0.6, 0.6 + max(fwidth(from), 0.2), from);
      colour *= 1.0 + 0.75 * parapet * (1.0 - smoothstep(1.0, 3.0, uPixel));
    } else {
      colour = relief(uWall, vMinutes, 0.55 + 0.7 * moon);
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
      colour += lamp * glow;
    }
    gl_FragColor = vec4(hazed(colour), 1.0);
  }
`

/** The buildings of the city as plain boxes with lit windows. They stand on the raised ground. */
export class Buildings {
  readonly mesh = new Object3D()
  private readonly material: ShaderMaterial
  private readonly detail: IUniform = { value: 1 }
  private readonly taller: IUniform = { value: 1 }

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
    for (const geometry of blockTiles(file)) {
      const mesh = new Mesh(geometry, this.material)
      const total = geometry.instanceCount
      const middle = geometry.boundingSphere!.center
      const seen = new Vector3()
      mesh.onBeforeRender = (_renderer, _scene, camera) => {
        // How far this tile is from the camera, compared with the middle of the view.
        const p = camera.projectionMatrix.elements
        seen.set(middle.x, middle.y, 0)
        const w = p[3] * seen.x + p[7] * seen.y + p[15]
        this.detail.value = detailAt((shared.uPixel.value * Math.max(w, 0)) / shared.uCentreW.value)
        geometry.instanceCount = Math.ceil(total * this.detail.value)
        this.material.uniformsNeedUpdate = true
      }
      this.mesh.add(mesh)
    }
  }

  setPixel(metresPerPixel: number): void {
    this.taller.value = tallerAt(metresPerPixel)
  }

  dispose(): void {
    for (const mesh of this.mesh.children) if (mesh instanceof Mesh) mesh.geometry.dispose()
    this.mesh.clear()
    this.material.dispose()
  }
}

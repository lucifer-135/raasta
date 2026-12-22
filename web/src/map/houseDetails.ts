import { InstancedBufferGeometry, Mesh, Object3D, PlaneGeometry, ShaderMaterial, type Camera, type IUniform } from "three"
import { boxes, type BoxAttributes } from "./boxes"
import { drawnColour } from "./colour"
import { PALETTE } from "./style"

/** From further away rooftops and shadows are smaller than a pixel. */
export const DETAILS_FROM_M = 2.4
const [ROOM, TANK] = [0, 1]

const roofVertex = (block: string) => /* glsl */ `
  ${block}
  attribute float aPart;
  varying vec3 vNormal;
  varying vec3 vRoof;
  varying vec3 vMetres;
  varying float vSeed;
  varying float vMinutes;
  varying float vLamps;
  varying float vLit;
  void main() {
    Block block = readBlock();
    vSeed = block.seed;
    float own = fract(block.seed * (aPart > 0.5 ? 7.3 : 3.7));
    bool room = aPart < 0.5;
    vec2 size = room ? clamp(vec2(aSize.x) * vec2(0.36, 0.28), 2.2, 6.0) : vec2(1.7);
    // Rooms stand in one corner of the roof and water tanks in another one.
    vec2 corner = (room ? vec2(0.24, 0.22) : vec2(-0.3, 0.26)) * (block.seed > 0.5 ? 1.0 : -1.0);
    float wanted = step(own, room ? 0.62 : 0.5) * step(6.0, aSize.x) * block.grown;
    float tall = (room ? 2.5 : 1.8) * wanted;
    vec2 at = aAt + block.turned * (corner * aSize.x + position.xy * size * wanted);
    vNormal = vec3(block.turned * normal.xy, normal.z);
    vRoof = vec3(position.xy, 0.5) * size.x;
    // The window pattern of the walls gives a room one lit window. A tank has none.
    vMetres = vec3((abs(normal.x) > 0.5 ? position.y : position.x) * size.x + 1.7, position.z * tall, tall);
    vLit = room ? 1.0 : 0.0;
    vMinutes = block.ground / uRelief / uMetresPerMinute;
    vLamps = 0.0;
    gl_Position = place(vec3(at, block.ground + (block.tall + position.z * tall) * uTaller), 0.0);
  }
`

const shadowVertex = (block: string) => /* glsl */ `
  ${block}
  varying vec2 vFrom; // metres from the middle
  varying vec2 vHalf; // half the side of the house, and how far the shadow reaches
  void main() {
    Block block = readBlock();
    float reach = 1.2 + block.tall * 0.38;
    vHalf = vec2(aSize.x * 0.5, reach);
    vFrom = position.xy * (aSize.x + 2.0 * reach);
    // The moon stands in the north-west.
    vec2 at = aAt + block.turned * vFrom + vec2(0.62, -0.42) * reach * 0.8;
    gl_Position = place(vec3(at, groundHeight(at) + 0.05), 0.003);
  }
`

const shadowFragment = /* glsl */ `
  uniform vec3 uShadow;
  varying vec2 vFrom;
  varying vec2 vHalf;
  varying float vDistance;
  void main() {
    vec2 out_of = max(abs(vFrom) - vHalf.x, 0.0);
    float dark = 1.0 - smoothstep(0.0, vHalf.y, length(out_of));
    gl_FragColor = vec4(uShadow, 0.62 * dark * dark * (1.0 - smoothstep(1.1, 2.0, vDistance)));
  }
`

type Uniforms = Record<string, IUniform>

/** Rooms and water tanks on the roofs, and shadows on the ground. Decoration, drawn only close to the camera. */
export class HouseDetails {
  readonly mesh = new Object3D()
  private readonly roofs: ShaderMaterial
  private readonly shadows: ShaderMaterial
  private readonly ground = new PlaneGeometry(1, 1)

  /**
   * `block` is the shader code that reads a building and `walls` the fragment code that paints one.
   * `prepare` sets the uniforms for a tile and returns how many metres one pixel covers there.
   */
  constructor(
    tiles: InstancedBufferGeometry[],
    block: string,
    walls: string,
    uniforms: Uniforms,
    prepare: (tile: InstancedBufferGeometry, camera: Camera) => number,
  ) {
    this.roofs = new ShaderMaterial({ uniforms, vertexShader: roofVertex(block), fragmentShader: walls })
    this.shadows = new ShaderMaterial({
      uniforms: { ...uniforms, uShadow: { value: drawnColour(PALETTE.shadow) } },
      vertexShader: shadowVertex(block),
      fragmentShader: shadowFragment,
      transparent: true,
      depthWrite: false,
    })
    const shape = boxes([
      { from: [-0.5, -0.5, 0], to: [0.5, 0.5, 1], part: ROOM },
      { from: [-0.5, -0.5, 0], to: [0.5, 0.5, 1], part: TANK },
    ])
    const { position } = this.ground.attributes as Pick<BoxAttributes, "position">
    const square = { position, index: this.ground.index! }
    for (const tile of tiles) {
      for (const [base, material, order] of [[square, this.shadows, 0.5], [shape, this.roofs, 0]] as const) {
        const { index, ...attributes } = base
        const geometry = new InstancedBufferGeometry()
        for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute)
        geometry.setIndex(index)
        geometry.setAttribute("aAt", tile.getAttribute("aAt"))
        geometry.setAttribute("aSize", tile.getAttribute("aSize"))
        geometry.boundingSphere = tile.boundingSphere
        const mesh = new Mesh(geometry, material)
        const total = tile.getAttribute("aAt").count
        mesh.renderOrder = order
        mesh.onBeforeRender = (_renderer, _scene, camera) => {
          const metresPerPixel = prepare(tile, camera)
          geometry.instanceCount = metresPerPixel < DETAILS_FROM_M ? total : 0
          material.uniformsNeedUpdate = true
        }
        this.mesh.add(mesh)
      }
    }
  }

  dispose(): void {
    for (const mesh of this.mesh.children) if (mesh instanceof Mesh) mesh.geometry.dispose()
    this.mesh.clear()
    this.ground.dispose()
    this.roofs.dispose()
    this.shadows.dispose()
  }
}

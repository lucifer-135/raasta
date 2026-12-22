import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector2 } from "three"
import { drawnColour } from "./colour"
import { GROUND_GLSL, HAZE_GLSL, type SharedUniforms } from "./hills"
import { LAND_GLSL, type Land } from "./land"
import { PALETTE } from "./style"

const STEP_M = 13
const ACROSS = 112
/** From further away a tree is a pixel or two. */
export const TREES_FROM_M = 3.4

/** A round crown of six segments. The graphics chip works on every corner of every tree, so it has only 19. */
function crown(): { position: BufferAttribute; index: BufferAttribute } {
  const SEGMENTS = 6
  const position: number[] = []
  for (const [height, radius, turn] of [[-0.75, 0.62, 0], [-0.1, 1, 0.5], [0.62, 0.74, 0]]) {
    for (let k = 0; k < SEGMENTS; k++) {
      const angle = ((k + turn) / SEGMENTS) * 2 * Math.PI
      position.push(Math.cos(angle) * radius, Math.sin(angle) * radius, height)
    }
  }
  position.push(0, 0, 1)
  const index: number[] = []
  for (let k = 0; k < SEGMENTS; k++) {
    const next = (k + 1) % SEGMENTS
    const [low, middle, high] = [0, SEGMENTS, 2 * SEGMENTS]
    index.push(low + k, low + next, middle + k, low + next, middle + next, middle + k)
    index.push(middle + k, middle + next, high + next, middle + k, high + next, high + k)
    index.push(high + k, high + next, 3 * SEGMENTS)
  }
  return { position: new BufferAttribute(new Float32Array(position), 3), index: new BufferAttribute(new Uint16Array(index), 1) }
}

const vertexShader = /* glsl */ `
  ${GROUND_GLSL}
  ${LAND_GLSL}
  attribute vec2 aCell;
  uniform vec2 uMiddle; // the square of the grid in the middle of the view
  varying vec3 vNormal;
  varying float vSeed;
  vec2 random(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
  void main() {
    vec2 square = aCell + uMiddle;
    vec2 own = random(square);
    vec2 at = (square + 0.12 + 0.76 * own) * ${STEP_M.toFixed(1)};
    vSeed = fract(own.x * 7.0 + own.y * 3.0);
    // Trees grow only in the parks and woods of OpenStreetMap. Everywhere else they have no size.
    float room = land(at).g;
    float rim = 1.0 - smoothstep(0.8, 1.0, length(aCell) / ${(ACROSS / 2).toFixed(1)});
    float size = step(3.0, room) * step(0.18, vSeed) * rim * (1.0 - smoothstep(2.6, ${TREES_FROM_M.toFixed(1)}, uPixel));
    vec3 crown = vec3(3.6, 3.6, 4.4) * (0.75 + 0.6 * vSeed) * (1.0 + 0.25 * uPixel);
    vNormal = position;
    vec3 local = position * crown * size;
    gl_Position = place(vec3(at + local.xy, groundHeight(at) + crown.z * 1.15 * size + local.z), 0.0);
  }
`

const fragmentShader = /* glsl */ `
  ${HAZE_GLSL}
  uniform vec3 uLeaf;
  uniform vec3 uGlint;
  varying vec3 vNormal;
  varying float vSeed;
  void main() {
    vec3 normal = normalize(vNormal);
    float moon = max(dot(normal, normalize(vec3(-0.62, 0.42, 0.66))), 0.0);
    vec3 colour = uLeaf * (0.3 + 0.8 * moon) * (0.62 + 0.6 * vSeed) * vec3(0.8 + 0.5 * fract(vSeed * 6.0), 1.0, 0.9);
    colour = mix(colour, uGlint, pow(moon, 6.0) * 0.16);
    gl_FragColor = vec4(hazed(colour), 1.0);
  }
`

/** Trees in the parks around the middle of the view. Their places are made up, which the map key says. */
export class Trees {
  readonly mesh: Mesh
  private readonly geometry = new InstancedBufferGeometry()
  private readonly material: ShaderMaterial
  private readonly middle = new Vector2()

  constructor(shared: SharedUniforms, land: Land) {
    const { position, index } = crown()
    this.geometry.setAttribute("position", position)
    this.geometry.setIndex(index)
    const cells = new Float32Array(ACROSS * ACROSS * 2)
    for (let i = 0; i < ACROSS * ACROSS; i++) cells.set([(i % ACROSS) - ACROSS / 2, Math.floor(i / ACROSS) - ACROSS / 2], 2 * i)
    this.geometry.setAttribute("aCell", new InstancedBufferAttribute(cells, 2))
    this.material = new ShaderMaterial({
      uniforms: {
        ...shared,
        ...land.uniforms,
        uMiddle: { value: this.middle },
        uLeaf: { value: drawnColour(PALETTE.leaf) },
        uGlint: { value: drawnColour(PALETTE.glint) },
      },
      vertexShader,
      fragmentShader,
    })
    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
  }

  /** Moves the grid in whole squares, so that every tree stays where it is while the map moves. */
  update(x: number, y: number, metresPerPixel: number): void {
    this.mesh.visible = metresPerPixel < TREES_FROM_M
    this.middle.set(Math.floor(x / STEP_M), Math.floor(y / STEP_M))
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}

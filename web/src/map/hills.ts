import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial } from "three"
import type { City } from "../data/types"
import { toScene } from "./geometry"

/** Ground height for each minute that the flood adds to trips from homes in a cell. */
export const METRES_PER_MINUTE = 40
/**
 * The model counts a home cut off by the flood as a 180-minute trip. Without a cap a few such
 * cells would tower over the real delays around them.
 */
export const MAX_MINUTES = 30

export function hillHeights(delay: number[], grid: City["grid"]): Float32Array {
  const cells = grid.cols * grid.rows
  if (delay.length !== cells) throw new Error(`The grid has ${cells} cells but the delay list has ${delay.length}.`)
  // Delay arrives in tenths of a minute, the unit the export uses to keep files small.
  return Float32Array.from(delay, (tenths) => Math.min(tenths / 10, MAX_MINUTES) * METRES_PER_MINUTE)
}

const vertexShader = /* glsl */ `
  varying float vHeight;
  varying vec3 vNormal;
  void main() {
    vHeight = position.z;
    vNormal = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

// Flat ground is invisible, so the map shows through wherever the flood adds no delay.
const fragmentShader = /* glsl */ `
  uniform vec3 uColour;
  varying float vHeight;
  varying vec3 vNormal;
  void main() {
    float alpha = smoothstep(0.0, 160.0, vHeight) * 0.6;
    if (alpha < 0.01) discard;
    float light = 0.55 + 0.45 * max(dot(normalize(vNormal), normalize(vec3(-0.4, 0.5, 0.8))), 0.0);
    gl_FragColor = vec4(uColour * light, alpha);
  }
`

/** One mesh over the delay grid, with a vertex at the centre of each cell. */
export class DelayGround {
  readonly mesh: Mesh
  private readonly geometry = new BufferGeometry()
  private readonly material: ShaderMaterial
  private readonly position: BufferAttribute

  constructor(grid: City["grid"], colour: string) {
    const { cols, rows, west, south, cellM } = grid
    const position = new Float32Array(cols * rows * 3)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const [x, y] = toScene(west + (c + 0.5) * cellM, south + (r + 0.5) * cellM)
        position.set([x, y, 0], (r * cols + c) * 3)
      }
    }
    const index: number[] = []
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c
        index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols)
      }
    }
    this.position = new BufferAttribute(position, 3)
    this.geometry.setAttribute("position", this.position)
    this.geometry.setIndex(index)
    this.geometry.computeVertexNormals()
    this.material = new ShaderMaterial({
      uniforms: { uColour: { value: new Color(colour) } },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    })
    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
  }

  setHeights(heights: Float32Array): void {
    const position = this.position.array as Float32Array
    for (let i = 0; i < heights.length; i++) position[3 * i + 2] = heights[i]
    this.position.needsUpdate = true
    this.geometry.computeVertexNormals()
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}

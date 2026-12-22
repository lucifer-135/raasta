import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, Object3D, PlaneGeometry, ShaderMaterial, type IUniform } from "three"
import type { City } from "../data/types"
import { drawnColour } from "./colour"
import { pathToScene } from "./geometry"
import { GLOW } from "./glow"
import { GROUND_GLSL, HAZE_GLSL, type SharedUniforms } from "./hills"
import { PALETTE } from "./style"
import { disposeTiles, tiled } from "./tiles"

const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const

const homeVertex = /* glsl */ `
  ${GROUND_GLSL}
  uniform float uLightPx;
  uniform vec2 uView;
  attribute vec3 aStyle; // corner of the light, brightness
  varying float vBright;
  varying float vPole; // from the lamp down to the ground, as a share of the size of the light
  varying vec2 vCorner;
  void main() {
    vBright = aStyle.z;
    vCorner = aStyle.xy;
    float ground = groundHeight(position.xy);
    float size = uLightPx * (0.7 + 0.6 * vBright);
    vec4 foot = projectionMatrix * modelViewMatrix * vec4(position.xy, ground, 1.0);
    gl_Position = place(vec3(position.xy, ground + max(uPixel, 5.5)), 0.03);
    vPole = (gl_Position.y / gl_Position.w - foot.y / foot.w) * uView.y / size;
    // Round on screen whatever the tilt of the map, like a lamp and unlike paint on the ground.
    gl_Position.xy += vCorner * size / uView * gl_Position.w;
  }
`

const homeFragment = /* glsl */ `
  ${HAZE_GLSL}
  uniform vec3 uColour;
  uniform float uLightPx;
  varying float vBright;
  varying float vPole;
  varying vec2 vCorner;
  void main() {
    float from = length(vCorner);
    // A small lamp in a wide faint glow, so that lamps close together light up the whole quarter.
    float light = exp(-from * from * 9.0) + 0.2 * exp(-from * from * 3.0) * (1.0 - smoothstep(0.6, 1.0, from));
    // Up close it is a lamp on a post beside the street.
    if (uLightPx > 5.0 && vCorner.y < 0.0 && vCorner.y > -vPole) {
      float post = 1.0 - smoothstep(0.4, 1.2, abs(vCorner.x) * uLightPx);
      light = max(light, post * 0.4 * smoothstep(5.0, 8.0, uLightPx));
    }
    gl_FragColor = vec4(uColour * light * (0.3 + 0.5 * vBright) * (1.0 - haze()), 1.0);
  }
`

/** A light for every so many people, where they live. It shows whose trips the hills are about. */
export class HomeLights {
  readonly mesh = new Object3D()
  private readonly material: ShaderMaterial

  constructor(homes: City["homes"], shared: SharedUniforms) {
    const at = pathToScene(homes.at)
    const count = at.length / 2
    // Four corners for each light: Windows draws WebGL's own points several times slower than triangles.
    const position = new Float32Array(count * 12)
    const style = new Float32Array(count * 12)
    const index = new Uint32Array(count * 6)
    for (let i = 0; i < count; i++) {
      const bright = (i * 0.618034) % 1
      CORNERS.forEach(([x, y], corner) => {
        position.set([at[2 * i], at[2 * i + 1], 0], 12 * i + 3 * corner)
        style.set([x, y, bright], 12 * i + 3 * corner)
      })
      const v = 4 * i
      index.set([v, v + 1, v + 2, v, v + 2, v + 3], 6 * i)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute("position", new BufferAttribute(position, 3))
    geometry.setAttribute("aStyle", new BufferAttribute(style, 3))
    geometry.setIndex(new BufferAttribute(index, 1))
    this.material = new ShaderMaterial({
      ...GLOW,
      uniforms: {
        ...shared,
        uLightPx: { value: 1 },
        uColour: { value: drawnColour(PALETTE.home) },
      },
      vertexShader: homeVertex,
      fragmentShader: homeFragment,
      side: DoubleSide,
    })
    for (const tile of tiled(geometry, this.material, 4)) this.mesh.add(tile)
  }

  setWidth(pixels: number): void {
    this.material.uniforms.uLightPx.value = pixels
  }

  dispose(): void {
    disposeTiles(this.mesh)
    this.material.dispose()
  }
}

export const FLASH_SECONDS = 1.6

/** How bright the lightning is so many seconds after a storm starts, 0 to 1: a weak flash, then a strong one. */
export function flashAt(seconds: number): number {
  if (seconds < 0 || seconds >= FLASH_SECONDS) return 0
  const pulse = (start: number, peak: number, fade: number) => {
    const since = seconds - start
    return since < 0 ? 0 : peak * Math.min(1, since / 0.05) * Math.exp(-Math.max(0, since - 0.05) / fade)
  }
  const ending = Math.min(1, (FLASH_SECONDS - seconds) / 0.3)
  return Math.max(pulse(0.1, 0.45, 0.09), pulse(0.42, 1, 0.3)) * ending
}

const rainFragment = /* glsl */ `
  uniform vec3 uColour;
  uniform float uTime;
  uniform float uRain;
  uniform float uDpr;
  float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
  // One sheet of streaks. Each column of the sheet has its own speed and its own gaps.
  float sheet(vec2 p, float width, float drop, float speed) {
    float column = floor(p.x / width);
    float own = hash(column);
    float fall = p.y / drop + uTime * speed * (0.8 + 0.4 * own) + own * 17.0;
    float across = abs(fract(p.x / width) - 0.5) * width;
    float along = fract(fall);
    float some = step(0.55, hash(column + floor(fall) * 13.7));
    return some * (1.0 - smoothstep(0.25, 0.9, across)) * smoothstep(0.0, 0.05, along) * (1.0 - smoothstep(0.05, 0.3, along));
  }
  void main() {
    vec2 p = gl_FragCoord.xy / uDpr;
    p.x += p.y * 0.16; // the wind
    float rain = sheet(p, 23.0, 210.0, 3.4) + 0.7 * sheet(p + 400.0, 13.0, 150.0, 2.9) + 0.5 * sheet(p + 900.0, 7.0, 95.0, 2.5);
    gl_FragColor = vec4(uColour * rain * 0.3 * uRain, 1.0);
  }
`

/** Rain in front of the camera while a storm plays. */
export class Rain {
  readonly mesh: Mesh
  private readonly geometry = new PlaneGeometry(2, 2)
  private readonly material: ShaderMaterial
  private readonly amount: IUniform = { value: 0 }

  constructor(shared: SharedUniforms) {
    this.material = new ShaderMaterial({
      ...GLOW,
      depthTest: false,
      uniforms: { ...shared, uRain: this.amount, uColour: { value: drawnColour(PALETTE.glint) } },
      vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: rainFragment,
    })
    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 10
    this.mesh.visible = false
  }

  setAmount(amount: number): void {
    this.amount.value = amount
    this.mesh.visible = amount > 0
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}

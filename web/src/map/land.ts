import { ClampToEdgeWrapping, LinearFilter, Texture, TextureLoader, Vector4, type IUniform } from "three"
import type { City } from "../data/types"
import { toScene } from "./geometry"
import { SHORE_M } from "./water"

/**
 * The picture the pipeline made of the ground: distance to the shore of rivers and lakes in red,
 * the same for parks in green, and in blue how brightly homes light up the streets.
 */
export class Land {
  readonly uniforms: Record<"uLand" | "uLandBox", IUniform>
  private readonly texture: Texture

  constructor({ west, south, cellM, cols, rows }: City["ground"], onLoad: () => void) {
    this.texture = new TextureLoader().load(`${import.meta.env.BASE_URL}data/ground.png`, onLoad)
    this.texture.minFilter = this.texture.magFilter = LinearFilter
    this.texture.wrapS = this.texture.wrapT = ClampToEdgeWrapping
    this.texture.generateMipmaps = false
    const [left, bottom] = toScene(west, south)
    const [right, top] = toScene(west + cols * cellM, south + rows * cellM)
    this.uniforms = {
      uLand: { value: this.texture },
      uLandBox: { value: new Vector4(left, bottom, right - left, top - bottom) },
    }
  }

  dispose(): void {
    this.texture.dispose()
  }
}

/** `land(at)` returns metres to the shore, metres to the edge of a park, and lamp light from 0 to 1. */
export const LAND_GLSL = /* glsl */ `
  uniform sampler2D uLand;
  uniform vec4 uLandBox;
  vec3 land(vec2 at) {
    vec2 uv = (at - uLandBox.xy) / uLandBox.zw;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(${(-SHORE_M).toFixed(1)}, ${(-SHORE_M).toFixed(1)}, 0.0);
    vec3 read = texture2D(uLand, uv).rgb;
    return vec3(read.rg * 255.0 - ${SHORE_M.toFixed(1)}, read.b);
  }
`

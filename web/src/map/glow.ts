import { AddEquation, CustomBlending, OneFactor, OneMinusSrcColorFactor, ZeroFactor, type ShaderMaterialParameters } from "three"

/**
 * Adds light to what is behind it and never goes past white, for lamps and rain. The shader writes
 * the light itself, already multiplied by its strength.
 */
export const GLOW: ShaderMaterialParameters = {
  transparent: true,
  depthWrite: false,
  blending: CustomBlending,
  blendEquation: AddEquation,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcColorFactor,
  blendSrcAlpha: ZeroFactor,
  blendDstAlpha: OneFactor,
}

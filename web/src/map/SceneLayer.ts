import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from "maplibre-gl"
import { Camera, Matrix4, Scene, Vector3, WebGLRenderer } from "three"
import type { City, RunData } from "../data/types"
import { Blend } from "../story/blend"
import { MERCATOR_PER_METRE, ORIGIN, ORIGIN_MERCATOR } from "./geometry"
import { DelayGround, hillHeights } from "./hills"
import { PALETTE } from "./style"
import { TrafficRibbons, tripsToScene } from "./traffic"

const BLEND_MS = 1500
const EARTH_CIRCUMFERENCE_M = 40_075_016.686

/** MapLibre draws 512-pixel tiles, so this is the ground size of one screen pixel at the origin. */
const metresPerPixel = (zoom: number) =>
  (EARTH_CIRCUMFERENCE_M * Math.cos((ORIGIN.lat * Math.PI) / 180)) / (512 * 2 ** zoom)

/**
 * Draws the moving sample trips and the delay ground with Three.js, on MapLibre's own canvas and
 * WebGL context. Scene units are metres east, north and up from the pipeline origin.
 */
export class SceneLayer implements CustomLayerInterface {
  readonly id = "traffic-and-delay"
  readonly type = "custom"
  readonly renderingMode = "3d"
  private map: MapLibreMap | null = null
  private renderer: WebGLRenderer | null = null
  private readonly scene = new Scene()
  private readonly camera = new Camera()
  private readonly model = new Matrix4()
    .makeTranslation(ORIGIN_MERCATOR.x, ORIGIN_MERCATOR.y, 0)
    .scale(new Vector3(MERCATOR_PER_METRE, -MERCATOR_PER_METRE, MERCATOR_PER_METRE))
  private readonly ground: DelayGround
  private readonly heights: Blend
  private ribbons: TrafficRibbons | null = null
  private trips: Blend | null = null
  private readonly blendMs: number
  private needsUpdate = true

  constructor(
    private readonly grid: City["grid"],
    private readonly reducedMotion: boolean,
  ) {
    // With reduced motion the picture changes at once and the dashes stand still.
    this.blendMs = reducedMotion ? 0 : BLEND_MS
    this.ground = new DelayGround(grid, PALETTE.hill)
    this.heights = new Blend(new Float32Array(grid.cols * grid.rows), this.blendMs)
    this.scene.add(this.ground.mesh)
  }

  /** Moves the picture to a run. `instant` skips the blend, for a change of storm. */
  show(run: RunData, instant = false): void {
    const now = performance.now()
    const points = tripsToScene(run.trips)
    if (!this.trips || !this.ribbons || this.ribbons.tripCount !== run.trips.length) {
      if (this.ribbons) {
        this.scene.remove(this.ribbons.mesh)
        this.ribbons.dispose()
      }
      this.ribbons = new TrafficRibbons(run.trips.length, PALETTE.traffic)
      this.scene.add(this.ribbons.mesh)
      this.trips = new Blend(points, this.blendMs)
    } else if (instant) this.trips.jump(points)
    else this.trips.retarget(points, now)
    const heights = hillHeights(run.delay, this.grid)
    if (instant) this.heights.jump(heights)
    else this.heights.retarget(heights, now)
    this.needsUpdate = true
    this.map?.triggerRepaint()
  }

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext): void {
    this.map = map
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true })
    this.renderer.autoClear = false
  }

  onRemove(): void {
    this.ground.dispose()
    this.ribbons?.dispose()
    this.renderer?.dispose()
    this.renderer = null
    this.map = null
  }

  render(_gl: WebGL2RenderingContext, options: CustomRenderMethodInput): void {
    if (!this.map || !this.renderer) return
    const now = performance.now()
    const blending = !this.heights.done(now) || (this.trips !== null && !this.trips.done(now))
    if (this.needsUpdate) {
      this.ground.setHeights(this.heights.at(now))
      if (this.trips && this.ribbons) this.ribbons.setPoints(this.trips.at(now))
      // One more update after the blend ends, so the final values are drawn exactly.
      this.needsUpdate = blending
    }
    this.ribbons?.setStyle(metresPerPixel(this.map.getZoom()), this.reducedMotion ? 0 : now / 1000)
    this.camera.projectionMatrix.fromArray(options.defaultProjectionData.mainMatrix).multiply(this.model)
    this.renderer.resetState()
    this.renderer.render(this.scene, this.camera)
    if (blending || !this.reducedMotion) this.map.triggerRepaint()
  }
}

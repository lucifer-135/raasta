import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from "maplibre-gl"
import { Camera, Matrix4, Mesh, PlaneGeometry, Scene, ShaderMaterial, type Object3D, Vector3, Vector4, WebGLRenderer } from "three"
import type { City, Report, RunData } from "../data/types"
import { Blend } from "../story/blend"
import { Barriers } from "./barriers"
import { PLANNED_BRIDGE_SPOT, findDecks, liftAt, pillarsOf, plannedDeck, raisedRail, type Deck } from "./bridges"
import { Buildings } from "./buildings"
import { Cars } from "./cars"
import { drawnColour } from "./colour"
import { MERCATOR_PER_METRE, ORIGIN, ORIGIN_MERCATOR, pathToScene, subdivide, toMetres, toScene } from "./geometry"
import {
  DelayGround,
  GROUND_GLSL,
  HAZE_GLSL,
  heightAt,
  reliefHeights,
  reliefShape,
  sharedUniforms,
  type ReliefShape,
  type SharedUniforms,
} from "./hills"
import { Land } from "./land"
import { flashAt, HomeLights, Rain } from "./night"
import { Pace } from "./pace"
import { Ribbons } from "./ribbons"
import { Beams, FloodCurtains, Pillars, type Curtain } from "./solids"
import { PALETTE } from "./style"
import { TrafficRibbons, tripsToScene } from "./traffic"
import { Trees } from "./trees"
import { Water } from "./water"

const BLEND_MS = 1500
const EARTH_CIRCUMFERENCE_M = 40_075_016.686
// Long straight lines need a point at least this often to follow the ground.
const LINE_STEP_M = 80
// Closer than this, hills keep their size on screen instead of growing around the camera.
const RELIEF_ZOOM = 13.5
// From further away the small streets are finer than a pixel and only cost time.
const STREETS_FROM_ZOOM = 12.4
// Sizes on screen, so the railway and its bridges stay visible at every zoom. They are far taller
// than life when the map is zoomed out, which the map key says.
const DECK_PX = 26
const RAIL_PX = 3
const DECK_THICK_PX = 5
const CLOSED_PX = 130
const SLOWED_PX = 20

/** MapLibre draws 512-pixel tiles, so this is the ground size of one screen pixel at the origin. */
const metresPerPixel = (zoom: number) =>
  (EARTH_CIRCUMFERENCE_M * Math.cos((ORIGIN.lat * Math.PI) / 180)) / (512 * 2 ** zoom)

/** A line width in pixels that grows from `far` at zoom 11 to `near` at zoom 17. */
const widthAt = (zoom: number, far: number, near: number) => {
  const share = (1.5 ** (Math.min(17, Math.max(11, zoom)) - 11) - 1) / (1.5 ** 6 - 1)
  return far + (near - far) * share
}

const ROAD_WIDTH: Record<string, number> = { motorway: 1.6, trunk: 1.6, primary: 1.3, secondary: 1.1 }

/**
 * Draws the whole city in 3D with Three.js, on MapLibre's own canvas and WebGL context: ground
 * that rises with the added delay, roads and railway on it, bridges, floods and moving traffic.
 * Scene units are metres east, north and up from the pipeline origin.
 */
export class SceneLayer implements CustomLayerInterface {
  readonly id = "city"
  readonly type = "custom"
  readonly renderingMode = "3d"
  private map: MapLibreMap | null = null
  private renderer: WebGLRenderer | null = null
  private readonly scene = new Scene()
  private readonly camera = new Camera()
  private readonly model = new Matrix4()
    .makeTranslation(ORIGIN_MERCATOR.x, ORIGIN_MERCATOR.y, 0)
    .scale(new Vector3(MERCATOR_PER_METRE, -MERCATOR_PER_METRE, MERCATOR_PER_METRE))
  private readonly shape: ReliefShape
  private readonly shared: SharedUniforms
  private readonly deckHeight = { value: 0 }
  private readonly floodGrowth = { value: 0 }
  private readonly decks: Deck[]
  private readonly planned: Deck
  private readonly ground: DelayGround
  private readonly curtains: FloodCurtains
  private readonly plannedMeshes: Mesh[]
  private readonly barriers: Barriers
  private readonly cars: Cars
  private readonly trees: Trees
  private readonly closed: Ribbons
  private readonly slowed: Ribbons
  private readonly water: Water
  private readonly land: Land
  private readonly buildings: Buildings
  private readonly streets: Ribbons
  private readonly rain: Rain
  private raining = false
  private stormStart = -Infinity
  private readonly parts: { mesh: Object3D; dispose(): void }[]
  private readonly widths: { part: { setWidth(pixels: number): void }; far: number; near: number }[]
  private readonly heights: Blend
  private readonly rise: Blend
  private readonly growth: Blend
  private traffic: TrafficRibbons | null = null
  private trips: Blend | null = null
  private readonly blendMs: number
  private needsUpdate = true
  private covered = false
  private pace = new Pace(1)

  constructor(
    private readonly city: City,
    buildings: ArrayBuffer,
    private readonly reducedMotion: boolean,
  ) {
    // With reduced motion the picture changes at once and the lights stand still.
    this.blendMs = reducedMotion ? 0 : BLEND_MS
    this.shape = reliefShape(city.grid)
    this.shared = sharedUniforms(this.shape)
    this.heights = new Blend(new Float32Array(this.shape.cols * this.shape.rows), this.blendMs)
    this.rise = new Blend(new Float32Array(1), this.blendMs)
    this.growth = new Blend(new Float32Array(1), this.blendMs)

    const juhi = city.spots.find((spot) => spot.id === PLANNED_BRIDGE_SPOT)
    if (!juhi) throw new Error(`city.json has no spot called ${PLANNED_BRIDGE_SPOT}.`)
    this.decks = findDecks(city)
    this.planned = plannedDeck(juhi)

    const { shared } = this
    const deck = this.deckHeight
    const planned = shared.uPlanned
    const onGround = (path: number[]) => ({ points: subdivide(pathToScene(path), LINE_STEP_M) })
    this.land = new Land(city.ground, () => this.repaint())
    this.water = new Water(this.shape, this.floodGrowth)
    this.ground = new DelayGround(this.shape, shared, this.water, this.land)
    this.buildings = new Buildings(buildings, shared, this.land)
    this.rain = new Rain(shared)
    const homes = new HomeLights(city.homes, shared)
    const river = new Ribbons(
      city.river.map(onGround),
      shared,
      { colour: PALETTE.river, bias: 0.006, deck, pattern: "river" },
      2,
    )
    const streets = new Ribbons(city.streets.map(onGround), shared, { colour: PALETTE.street, lamplit: this.land, bias: 0.008, deck }, 3)
    const roads = new Ribbons(
      city.roads.map((road) => ({ ...onGround(road.path), width: ROAD_WIDTH[road.cls] ?? 0.8 })),
      shared,
      { colour: PALETTE.road, deck, pattern: "road" },
      4,
    )
    this.slowed = new Ribbons([], shared, { colour: PALETTE.slowed, bias: 0.013, deck, pattern: "slowed" }, 5)
    this.closed = new Ribbons([], shared, { colour: PALETTE.closed, bias: 0.014, deck, pattern: "closed" }, 5)
    const tracks = raisedRail(city.rail.map(pathToScene), pathToScene(juhi.lines[0]))
    const rail = new Beams(tracks, shared, {
      colour: PALETTE.rail,
      topPx: RAIL_PX,
      bottomPx: 0,
      deck,
      look: "rail",
    })
    const concrete = { colour: PALETTE.deck, bottomPx: -DECK_THICK_PX, deck }
    const bridges = new Beams(this.decks, shared, { ...concrete, topPx: 0, look: "deck" })
    const railLines = tracks.map(({ points }) => points)
    const pillars = new Pillars(this.decks.flatMap((bridge) => pillarsOf(bridge, railLines)), shared, concrete)
    // Without a shadow a raised deck looks like a line painted on the ground.
    const shadows = new Ribbons(
      this.decks.map(({ points }) => ({ points })),
      shared,
      { colour: PALETTE.shadow, opacity: 0.6, bias: 0.009, deck },
      4,
    )
    const bridgeRoads = new Ribbons(this.decks, shared, { colour: PALETTE.road, bias: 0.012, deck, pattern: "road" }, 6)
    const green = { colour: PALETTE.planned, bottomPx: -DECK_THICK_PX, deck, rise: planned }
    const plannedBridge = new Beams([this.planned], shared, { ...green, topPx: 0, look: "planned" })
    const plannedPillars = new Pillars(pillarsOf(this.planned, railLines), shared, green)
    this.curtains = new FloodCurtains(shared, this.floodGrowth)
    this.barriers = new Barriers(shared, this.floodGrowth)
    this.cars = new Cars(shared, deck)
    this.trees = new Trees(shared, this.land)
    this.streets = streets
    this.parts = [
      new FarGround(shared),
      this.ground,
      this.buildings,
      river,
      streets,
      roads,
      this.slowed,
      this.closed,
      shadows,
      rail,
      bridges,
      bridgeRoads,
      plannedBridge,
      this.curtains,
      homes,
      this.rain,
      pillars,
      plannedPillars,
      this.barriers,
      this.cars,
      this.trees,
    ]
    this.widths = [
      { part: river, far: 3, near: 60 },
      { part: homes, far: 1.1, near: 10 },
      { part: streets, far: 0.35, near: 5 },
      { part: roads, far: 0.8, near: 13 },
      { part: bridgeRoads, far: 1.6, near: 13 },
      { part: this.slowed, far: 1.6, near: 13 },
      { part: this.closed, far: 6, near: 26 },
      { part: rail, far: 1.8, near: 7 },
      { part: bridges, far: 5, near: 20 },
      { part: pillars, far: 5, near: 20 },
      { part: shadows, far: 4, near: 30 },
      { part: plannedBridge, far: 7, near: 24 },
      { part: plannedPillars, far: 7, near: 24 },
      { part: this.barriers, far: 7, near: 30 },
    ]
    for (const part of this.parts) this.scene.add(part.mesh)
    this.scene.add(this.ground.lines)
    this.plannedMeshes = [plannedBridge.mesh, plannedPillars.mesh]
  }

  /** Stops the animation while a sheet covers the map. It would keep the graphics chip busy for nothing. */
  setCovered(covered: boolean): void {
    this.covered = covered
    if (!covered) this.map?.triggerRepaint()
  }

  /** Moves the picture to a run. `instant` skips the blend, for a change of storm. */
  show(run: RunData, instant = false): void {
    const points = tripsToScene(run.trips)
    if (!this.trips || !this.traffic || this.traffic.tripCount !== run.trips.length) {
      if (this.traffic) {
        this.scene.remove(this.traffic.mesh)
        this.traffic.dispose()
      }
      this.traffic = new TrafficRibbons(run.trips.length, this.decks, this.planned, this.shared, this.deckHeight)
      this.scene.add(this.traffic.mesh)
      this.trips = new Blend(points, this.blendMs)
    } else this.move(this.trips, points, instant)
    this.move(this.heights, reliefHeights(run.delay, this.city.grid), instant)
    this.repaint()
  }

  /** Marks the reported places: a red column where a road is closed, a low orange one where it is slow. */
  setFlooded(reports: Report[], raining: boolean): void {
    const curtains: Curtain[] = []
    const outlines: number[][] = []
    const lines = { closed: [] as { points: number[] }[], slowed: [] as { points: number[] }[] }
    for (const report of reports) {
      const spot = this.city.spots.find((s) => s.id === report.spotId)
      if (!spot) continue
      const state = report.closed ? "closed" : "slowed"
      const outline = pathToScene(spot.outline)
      outlines.push(outline)
      curtains.push({
        outline: subdivide(outline, LINE_STEP_M),
        tallPx: report.closed ? CLOSED_PX : SLOWED_PX,
        colour: PALETTE[state],
      })
      lines[state].push(...spot.lines.map((path) => ({ points: subdivide(pathToScene(path), LINE_STEP_M) })))
    }
    const willRain = raining && !this.reducedMotion
    if (willRain && !this.raining) this.stormStart = performance.now()
    this.raining = willRain
    this.curtains.setCurtains(curtains)
    // The old water stays where it was while it drains away.
    if (outlines.length > 0) this.water.setOutlines(outlines)
    this.closed.setLines(lines.closed)
    if (outlines.length > 0) this.barriers.setLines(lines.closed.map(({ points }) => points))
    this.slowed.setLines(lines.slowed)
    this.move(this.growth, Float32Array.of(curtains.length > 0 ? 1 : 0), curtains.length === 0)
    this.repaint()
  }

  /** Raises or lowers the bridge planned at Juhi Khalwa. */
  setPlannedBridge(open: boolean): void {
    this.move(this.rise, Float32Array.of(open ? 1 : 0), false)
    this.repaint()
  }

  /** How many pixels a point on the drawn ground, or on a bridge there, sits from its place on the flat map. */
  offsetOnScreen(east: number, north: number): [number, number] {
    if (!this.map) return [0, 0]
    const [x, y] = toScene(east, north)
    const lift = Math.max(liftAt(this.decks, x, y), liftAt([this.planned], x, y) * this.shared.uPlanned.value)
    const height =
      heightAt(this.heights.at(performance.now()), this.shape, x, y) * this.shared.uRelief.value +
      lift * this.deckHeight.value
    const { clientWidth, clientHeight } = this.map.getCanvas()
    const at = (z: number) => {
      const clip = new Vector4(x, y, z, 1).applyMatrix4(this.camera.projectionMatrix)
      return [(clip.x / clip.w) * 0.5 * clientWidth, (-clip.y / clip.w) * 0.5 * clientHeight]
    }
    const [flat, raised] = [at(0), at(height)]
    return [raised[0] - flat[0], raised[1] - flat[1]]
  }

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext): void {
    this.map = map
    this.pace = new Pace(map.getPixelRatio())
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true })
    this.renderer.autoClear = false
    // Builds the shaders of hidden parts too, so that the picture does not stop when a storm starts.
    this.renderer.compile(this.scene, this.camera)
  }

  onRemove(): void {
    for (const part of this.parts) part.dispose()
    this.water.dispose()
    this.land.dispose()
    this.traffic?.dispose()
    this.renderer?.dispose()
    this.renderer = null
    this.map = null
  }

  render(_gl: WebGL2RenderingContext, options: CustomRenderMethodInput): void {
    if (!this.map || !this.renderer) return
    const now = performance.now()
    const blends = [this.heights, this.rise, this.growth, ...(this.trips ? [this.trips] : [])]
    const blending = blends.some((blend) => !blend.done(now))
    if (this.needsUpdate) {
      this.ground.setHeights(this.heights.at(now))
      this.shared.uPlanned.value = this.rise.at(now)[0]
      for (const mesh of this.plannedMeshes) mesh.visible = this.shared.uPlanned.value > 0
      this.floodGrowth.value = this.growth.at(now)[0]
      this.barriers.mesh.visible = this.floodGrowth.value > 0
      this.rain.setAmount(this.raining ? this.floodGrowth.value : 0)
      if (this.trips && this.traffic) this.traffic.setPoints(this.trips.at(now))
      // One more update after the blend ends, so the final values are drawn exactly.
      this.needsUpdate = blending
    }
    this.shared.uFlash.value = this.raining ? flashAt((now - this.stormStart) / 1000) : 0
    this.shared.uTime.value = this.reducedMotion ? 0 : (now / 1000) % 3600
    this.traffic?.setTime(this.reducedMotion ? 0 : now / 1000)
    this.camera.projectionMatrix.fromArray(options.defaultProjectionData.mainMatrix).multiply(this.model)

    const zoom = this.map.getZoom()
    const pixel = metresPerPixel(zoom)
    this.shared.uPixel.value = pixel
    this.buildings.setPixel(pixel)
    this.shared.uDpr.value = this.map.getPixelRatio()
    const { clientWidth, clientHeight } = this.map.getCanvas()
    this.shared.uView.value.set(clientWidth, clientHeight)
    this.shared.uRelief.value = Math.min(1, pixel / metresPerPixel(RELIEF_ZOOM))
    this.deckHeight.value = DECK_PX * pixel
    const centre = this.map.getCenter()
    const [x, y] = toScene(...toMetres(centre.lng, centre.lat))
    this.shared.uCentreW.value = new Vector4(x, y, 0, 1).applyMatrix4(this.camera.projectionMatrix).w
    const p = this.camera.projectionMatrix.elements
    this.shared.uDepth.value = p[14] - (p[10] / p[11]) * p[15]
    this.streets.mesh.visible = zoom > STREETS_FROM_ZOOM
    for (const { part, far, near } of this.widths) part.setWidth(widthAt(zoom, far, near))
    this.trees.update(x, y, pixel)
    if (this.traffic) {
      // A tilted map shows about this much ground around its middle before the haze closes in.
      const view = { x, y, reach: Math.hypot(clientWidth, clientHeight) * pixel }
      this.cars.update(this.traffic.trips, this.traffic.lights(pixel), view, this.shared.uPlanned.value, pixel)
    }

    this.renderer.resetState()
    this.renderer.clearDepth()
    this.renderer.render(this.scene, this.camera)
    if (this.covered || (!blending && this.reducedMotion)) return
    const ratio = this.pace.frame(now)
    // Not from inside a frame: the map changes the size of the canvas it is drawing on.
    if (ratio !== null) setTimeout(() => this.map?.setPixelRatio(ratio))
    this.map.triggerRepaint()
  }

  private move(blend: Blend, values: Float32Array, instant: boolean): void {
    if (instant) blend.jump(values)
    else blend.retarget(values, performance.now())
  }

  private repaint(): void {
    this.needsUpdate = true
    this.map?.triggerRepaint()
  }
}

/** Flat ground far beyond the study area, so the city does not end in empty space. */
class FarGround {
  readonly mesh: Mesh
  private readonly geometry = new PlaneGeometry(90_000, 90_000, 60, 60)
  private readonly material: ShaderMaterial

  constructor(shared: SharedUniforms) {
    this.material = new ShaderMaterial({
      uniforms: { ...shared, uGround: { value: drawnColour(PALETTE.ground) } },
      vertexShader: `${GROUND_GLSL} void main() { gl_Position = place(vec3(position.xy, 0.0), -0.02); }`,
      fragmentShader: `${HAZE_GLSL} uniform vec3 uGround; void main() { gl_FragColor = vec4(hazed(uGround), 1.0); }`,
    })
    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -1
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}

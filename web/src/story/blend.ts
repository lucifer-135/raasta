const ease = (t: number) => t * t * (3 - 2 * t)

/**
 * Moves a list of numbers smoothly from what is on screen to a new target. Retargeting halfway
 * starts from the values shown at that moment, so quick clicks never make the picture jump.
 */
export class Blend {
  private from: Float32Array
  private to: Float32Array
  private readonly current: Float32Array
  private start = Number.NEGATIVE_INFINITY

  constructor(
    values: Float32Array,
    private readonly durationMs: number,
  ) {
    this.from = Float32Array.from(values)
    this.to = Float32Array.from(values)
    this.current = Float32Array.from(values)
  }

  retarget(next: Float32Array, now: number): void {
    if (next.length !== this.to.length) {
      throw new Error(`Blend holds ${this.to.length} values but the new target has ${next.length}.`)
    }
    this.from = Float32Array.from(this.at(now))
    this.to = Float32Array.from(next)
    this.start = now
  }

  jump(next: Float32Array): void {
    this.retarget(next, 0)
    this.start = Number.NEGATIVE_INFINITY
  }

  at(now: number): Float32Array {
    const t = this.progress(now)
    const e = ease(t)
    for (let i = 0; i < this.current.length; i++) this.current[i] = this.from[i] + (this.to[i] - this.from[i]) * e
    if (t === 1) this.current.set(this.to)
    return this.current
  }

  done(now: number): boolean {
    return this.progress(now) === 1
  }

  private progress(now: number): number {
    if (this.durationMs <= 0) return 1
    return Math.min(1, Math.max(0, (now - this.start) / this.durationMs))
  }
}

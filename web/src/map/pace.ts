export const FRAMES_JUDGED = 40
// Slower than this looks jerky. It is a little under 40 frames a second.
const TOO_SLOW_MS = 26
const PAUSE_MS = 250
const STEP = 0.8
const LOWEST_RATIO = 0.75

/**
 * Keeps the picture moving on a slow graphics chip by drawing fewer pixels. It only ever goes
 * down, because a picture that keeps changing its sharpness is worse than a soft one.
 */
export class Pace {
  private last = 0
  private frames = 0
  private total = 0

  constructor(private ratio: number) {}

  /** Call for each frame of a running animation. Returns the new pixel ratio when it has to change. */
  frame(now: number): number | null {
    const gap = now - this.last
    this.last = now
    if (gap > PAUSE_MS) return null
    this.total += gap
    if (++this.frames < FRAMES_JUDGED) return null
    const average = this.total / this.frames
    this.frames = this.total = 0
    if (average <= TOO_SLOW_MS || this.ratio <= LOWEST_RATIO) return null
    this.ratio = Math.max(LOWEST_RATIO, this.ratio * STEP)
    return this.ratio
  }
}

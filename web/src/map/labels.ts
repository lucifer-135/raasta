/** A label as it stands on the map, in screen pixels: its foot, its plate, and the post between them. */
export type Plate = { x: number; y: number; width: number; height: number; post: number; rank: number }

const GAP_PX = 4
const MOST_STEPS = 4

/**
 * Gives each label a post length at which no two plates cover each other. The labels with the lowest
 * rank choose first. One that finds no room a few steps above its place gets null and is not shown.
 */
export function arrange(plates: Plate[]): (number | null)[] {
  const posts: (number | null)[] = plates.map(() => null)
  const taken: { left: number; right: number; top: number; bottom: number }[] = []
  const byRank = plates.map((_, i) => i).sort((a, b) => plates[a].rank - plates[b].rank || a - b)
  for (const i of byRank) {
    const { x, y, width, height, post } = plates[i]
    for (let step = 0; step < MOST_STEPS; step++) {
      const longer = post + step * (height + GAP_PX)
      const box = { left: x - width / 2, right: x + width / 2, top: y - longer - height, bottom: y - longer }
      const covers = taken.some(
        (other) =>
          box.left < other.right + GAP_PX &&
          other.left < box.right + GAP_PX &&
          box.top < other.bottom &&
          other.top < box.bottom,
      )
      if (covers) continue
      taken.push(box)
      posts[i] = longer
      break
    }
  }
  return posts
}

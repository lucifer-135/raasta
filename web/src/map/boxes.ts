import { BufferAttribute } from "three"

/** A box from one corner to the opposite one. `part` tells the shader what it is a part of. */
export type Box = { from: [number, number, number]; to: [number, number, number]; part?: number }

export type BoxAttributes = Record<"position" | "normal" | "aPart", BufferAttribute> & { index: BufferAttribute }

/** Boxes without a floor, which nobody sees. Each face has its own corners, so that its edges stay sharp. */
export function boxes(list: Box[]): BoxAttributes {
  const position: number[] = []
  const normal: number[] = []
  const part: number[] = []
  const index: number[] = []
  for (const { from: [x0, y0, z0], to: [x1, y1, z1], part: own = 0 } of list) {
    const face = (corners: number[], ...[x, y, z]: [number, number, number]) => {
      const v = position.length / 3
      position.push(...corners)
      for (let corner = 0; corner < 4; corner++) normal.push(x, y, z)
      part.push(own, own, own, own)
      index.push(v, v + 1, v + 2, v, v + 2, v + 3)
    }
    face([x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1], 1, 0, 0)
    face([x0, y1, z0, x0, y0, z0, x0, y0, z1, x0, y1, z1], -1, 0, 0)
    face([x1, y1, z0, x0, y1, z0, x0, y1, z1, x1, y1, z1], 0, 1, 0)
    face([x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1], 0, -1, 0)
    face([x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], 0, 0, 1)
  }
  return {
    position: new BufferAttribute(new Float32Array(position), 3),
    normal: new BufferAttribute(new Float32Array(normal), 3),
    aPart: new BufferAttribute(new Float32Array(part), 1),
    index: new BufferAttribute(new Uint16Array(index), 1),
  }
}

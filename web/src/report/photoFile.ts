/** Enough for the small print of a newspaper cutting, and well under the size the server accepts. */
export const LONGEST_SIDE_PX = 1600
const JPEG_QUALITY = 0.85

export function fitWithin(width: number, height: number): [number, number] {
  const scale = Math.min(1, LONGEST_SIDE_PX / Math.max(width, height))
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
}

/**
 * A picture file as a smaller JPEG data URL. Drawing it again also drops the hidden data of the
 * file, such as the position a phone saves in it.
 */
export async function toPhoto(file: Blob): Promise<string> {
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("This file is not a photo that the browser can open. Use a JPG or PNG.")
  })
  const canvas = document.createElement("canvas")
  ;[canvas.width, canvas.height] = fitWithin(picture.width, picture.height)
  const context = canvas.getContext("2d")
  if (!context) throw new Error("This browser cannot prepare the photo.")
  context.fillStyle = "white" // a see-through picture would turn black as a JPEG
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  return canvas.toDataURL("image/jpeg", JPEG_QUALITY)
}

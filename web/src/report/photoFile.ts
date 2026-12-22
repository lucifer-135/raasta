// Run by Node for the test pictures too, so its import needs the ".ts" ending.
import { MAX_PHOTO_LENGTH } from "./extract.ts"

/** The model sees every picture at about this size, so a larger one only takes longer to send. */
export const LONGEST_SIDE_PX = 1024
const JPEG_QUALITIES = [0.85, 0.7, 0.55, 0.4]

export function fitWithin(width: number, height: number): [number, number] {
  const scale = Math.min(1, LONGEST_SIDE_PX / Math.max(width, height))
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
}

/** The best quality at which the photo is small enough to send. */
export function saveWithin(save: (quality: number) => string): string {
  for (const quality of JPEG_QUALITIES) {
    const photo = save(quality)
    if (photo.length <= MAX_PHOTO_LENGTH) return photo
  }
  throw new Error("This photo has too much detail to send. Crop it to one story.")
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
  return saveWithin((quality) => canvas.toDataURL("image/jpeg", quality))
}

import { Say } from '@/i18n/say'
import { keep } from './device-store'
import { showPhoto } from './photos'
import { toHex } from './proof-file'

const SIDE = 320
const MAX_BYTES = 60_000 // the database refuses more

/** A small square JPEG. Drawing the picture again leaves its hidden data behind, such as where it was taken. */
export async function preparePhoto(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Say('photoUnreadable') })
  const side = Math.min(image.width, image.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIDE
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.fillStyle = '#fff'
  context.fillRect(0, 0, SIDE, SIDE)
  // In a tall picture the face is usually above the middle.
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 3, side, side, 0, 0, SIDE, SIDE)
  image.close()
  for (const quality of [0.86, 0.7, 0.5, 0.3]) {
    const picture = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality))
    if (picture && picture.size <= MAX_BYTES) return picture
  }
  throw new Say('photoUnreadable')
}

/** The row that keeps a picture. Without a person it is the owner's own. */
export const photoRow = async (id: string, borrower_id: string | null, picture: Blob) =>
  ({ id, borrower_id, content: toHex(new Uint8Array(await picture.arrayBuffer())) })

export const forgetPhoto = (id: string) => keep(`photo ${id}`, undefined)
/** Shows a picture while it is being saved. If that fails, this device does not keep it either. */
export async function showWhile(id: string, picture: Blob, saving: () => Promise<void>) {
  showPhoto(id, picture)
  try {
    await saving()
  } catch (e) {
    void forgetPhoto(id)
    throw e
  }
}

import { Say } from '@/i18n'

const MAX_BYTES = 4 * 1024 * 1024 // the database refuses more
const MAX_SIDE = 2200 // a full page of handwriting stays readable

/** Shrinks a photo and drops its hidden data, such as where it was taken. PDFs go in as they are. */
export async function prepareProof(file: File): Promise<{ mime: string; bytes: Uint8Array }> {
  let blob: Blob = file
  if (file.type !== 'application/pdf') {
    const image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Say('fileUnreadable') })
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.width * scale)
    canvas.height = Math.round(image.height * scale)
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Say('fileUnreadable'))), 'image/jpeg', 0.82))
  }
  if (blob.size > MAX_BYTES) throw new Say('fileTooBig')
  return { mime: blob.type, bytes: new Uint8Array(await blob.arrayBuffer()) }
}

/** Postgres sends and receives file bytes as \x followed by hex. */
export const toHex = (bytes: Uint8Array) => '\\x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
export function fromHex(hex: string) {
  const bytes = new Uint8Array((hex.length - 2) / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(2 + i * 2, 4 + i * 2), 16)
  return bytes
}

import { backend } from './backend'
import { keep, recall } from './device-store'
import { fromHex } from './proof-file'

/** People's pictures. One never changes (a new picture is a new row), so a device fetches it once. */
const urls = new Map<string, Promise<string | undefined>>()
let wanted: Map<string, (content?: string) => void> | undefined

/** Asks for every picture a page needs together, not one by one. */
const fetchContent = (id: string) => new Promise<string | undefined>((resolve) => {
  if (!wanted) {
    const batch = (wanted = new Map())
    setTimeout(async () => {
      wanted = undefined
      const ids = [...batch.keys()] as string[]
      for (let i = 0; i < ids.length; i += 50) {
        const { data } = await backend().from('photos').select('id, content').in('id', ids.slice(i, i + 50))
        for (const id of ids.slice(i, i + 50)) batch.get(id)(data?.find((row) => row.id === id)?.content)
      }
    }, 20)
  }
  wanted.set(id, resolve)
})

async function load(id: string) {
  let picture = await recall<Blob>(`photo ${id}`)
  if (!picture) {
    const content = await fetchContent(id)
    if (!content) return undefined
    picture = new Blob([fromHex(content)], { type: 'image/jpeg' })
    void keep(`photo ${id}`, picture)
  }
  return URL.createObjectURL(picture)
}

export function photoUrl(id: string) {
  const found = urls.get(id)
  if (found) return found
  const url = load(id).catch(() => undefined)
  urls.set(id, url)
  void url.then((made) => { if (!made) urls.delete(id) }) // try again next time
  return url
}
/** Shows a picture just taken without waiting for it to be saved. */
export const showPhoto = (id: string, picture: Blob) => {
  urls.set(id, Promise.resolve(URL.createObjectURL(picture)))
  void keep(`photo ${id}`, picture)
}

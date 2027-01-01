/** Hands a file made on this device to the person. */
export async function saveFile(file: Blob, name: string) {
  if (process.env.APP_BUILD === '1') return (await import('./phone')).shareFile(file, name) // an app's pages cannot save a file by themselves
  const url = URL.createObjectURL(file)
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000) // some browsers read the file only after the click returns
}

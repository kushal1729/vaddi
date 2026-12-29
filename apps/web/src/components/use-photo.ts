'use client'
import { useEffect, useState } from 'react'
import { photoUrl } from '@/lib/photos'

/** The address of a person's picture once it is here, or undefined. */
export function usePhoto(id?: string) {
  const [shown, setShown] = useState<{ id: string; url: string }>()
  useEffect(() => {
    if (!id) return
    let gone = false
    void photoUrl(id).then((url) => { if (url && !gone) setShown({ id, url }) })
    return () => { gone = true }
  }, [id])
  return shown?.id === id ? shown?.url : undefined
}

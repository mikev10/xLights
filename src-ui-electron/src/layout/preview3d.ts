import { useEffect, useState } from 'react'

const KEY = 'xl.preview3d'
/** House preview in 3D (default on). Stored in localStorage; the storage event keeps the main window and the preview window in step. */
export function usePreview3d(): [boolean, (v: boolean) => void] {
  const read = () => localStorage.getItem(KEY) !== '0'
  const [on, setOn] = useState(read)
  useEffect(() => {
    const h = (e: StorageEvent) => { if (e.key === KEY || e.key === null) setOn(read()) }
    const l = () => setOn(read())
    window.addEventListener('storage', h); window.addEventListener('xl-preview3d', l)
    return () => { window.removeEventListener('storage', h); window.removeEventListener('xl-preview3d', l) }
  }, [])
  return [on, v => { localStorage.setItem(KEY, v ? '1' : '0'); window.dispatchEvent(new Event('xl-preview3d')) }]
}

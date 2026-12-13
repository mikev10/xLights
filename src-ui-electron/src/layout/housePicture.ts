import { useEffect, useState } from 'react'

const KEY = 'xl.housePicture'
/** "Show house picture" (default on). Stored in localStorage; the storage event keeps the main window and the preview window in step. */
export function useHousePicture(): [boolean, (v: boolean) => void] {
  const read = () => localStorage.getItem(KEY) !== '0'
  const [on, setOn] = useState(read)
  useEffect(() => {
    const h = (e: StorageEvent) => { if (e.key === KEY || e.key === null) setOn(read()) }
    const l = () => setOn(read())
    window.addEventListener('storage', h); window.addEventListener('xl-housepic', l)
    return () => { window.removeEventListener('storage', h); window.removeEventListener('xl-housepic', l) }
  }, [])
  return [on, v => { localStorage.setItem(KEY, v ? '1' : '0'); window.dispatchEvent(new Event('xl-housepic')) }]
}

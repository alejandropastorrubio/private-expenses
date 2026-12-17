import { useState } from 'react'

/** Per-device UI preference. Storage may be unavailable; the app works without it. */
export function usePref<T extends string>(
  key: string,
  allowed: readonly T[],
): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const v = localStorage.getItem(`pref:${key}`)
      if (v && (allowed as readonly string[]).includes(v)) return v as T
    } catch {
      /* ignore */
    }
    return allowed[0]
  })
  const set = (v: T) => {
    setValue(v)
    try {
      localStorage.setItem(`pref:${key}`, v)
    } catch {
      /* ignore */
    }
  }
  return [value, set]
}

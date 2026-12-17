import { useSyncExternalStore } from 'react'

export type Toast = { id: number; message: string; actionLabel?: string; onAction?: () => void }

let current: Toast | null = null
let seq = 0
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function set(t: Toast | null) {
  current = t
  for (const l of listeners) l()
}

export function showToast(t: Omit<Toast, 'id'>, ms = 5000) {
  clearTimeout(timer)
  set({ ...t, id: ++seq })
  timer = setTimeout(() => set(null), ms)
}

export function dismissToast() {
  clearTimeout(timer)
  set(null)
}

export function useToast() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => {
        listeners.delete(l)
      }
    },
    () => current,
  )
}

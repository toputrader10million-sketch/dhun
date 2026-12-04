'use client'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * Q5.23 — recent searches (local-only, max 8, newest first).
 * Persisted under 'dhun-searches'. Saved on a committed search (Enter,
 * suggestion pick, voice final) — not on every keystroke.
 */
interface SearchesState {
  items: string[]
  push: (q: string) => void
  remove: (q: string) => void
  clear: () => void
}

const MAX_RECENT = 8

export const useSearches = create<SearchesState>()(
  persist(
    (set) => ({
      items: [],
      push: (q) => {
        const v = q.trim()
        if (!v) return
        set((s) => ({ items: [v, ...s.items.filter((i) => i.toLowerCase() !== v.toLowerCase())].slice(0, MAX_RECENT) }))
      },
      remove: (q) => set((s) => ({ items: s.items.filter((i) => i !== q) })),
      clear: () => set({ items: [] }),
    }),
    { name: 'dhun-searches' }
  )
)

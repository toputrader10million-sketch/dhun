'use client'
import { create } from 'zustand'

/**
 * Q5.19 — command palette (⌘/Ctrl+K) state.
 * Module-level store so the global keyboard hook, the sidebar button and
 * the palette itself can open/close it without prop drilling. The query
 * lives here too — every path that OPENS the palette resets it, because
 * Radix's onOpenChange never fires for external open flips (Ctrl+K).
 */
interface PaletteState {
  open: boolean
  query: string
  setOpen: (open: boolean) => void
  toggle: () => void
  setQuery: (q: string) => void
}

export const usePalette = create<PaletteState>((set, get) => ({
  open: false,
  query: '',
  setOpen: (open) => set(() => (open ? { open, query: '' } : { open })),
  toggle: () => {
    const next = !get().open
    set(() => (next ? { open: next, query: '' } : { open: next }))
  },
  setQuery: (query) => set({ query }),
}))

'use client'
import { create } from 'zustand'
import { toast } from 'sonner'
import type { LibraryTrack, MusicItem, PlaylistDetail, PlaylistSummary } from '@/lib/types'
import { useSettings } from './settings'
import { useOffline } from './offline'
import { withUndo } from '@/lib/undo'

interface LibraryState {
  favorites: LibraryTrack[]
  playlists: PlaylistSummary[]
  history: LibraryTrack[]
  loaded: boolean
  loadAll: () => Promise<void>
  loadHistory: () => Promise<void>
  isFavorite: (trackId: string) => boolean
  toggleFavorite: (item: MusicItem) => Promise<void>
  refreshPlaylists: () => Promise<void>
  createPlaylist: (name: string, description?: string, silent?: boolean) => Promise<string | null>
  deletePlaylist: (id: string) => Promise<void>
  addToPlaylist: (playlistId: string, playlistName: string, item: MusicItem) => Promise<void>
  removeFromPlaylist: (playlistId: string, itemId: string, item?: MusicItem) => Promise<void>
  getPlaylistDetail: (id: string) => Promise<PlaylistDetail | null>
  clearHistory: () => Promise<void>
}

function itemToTrack(item: MusicItem): Omit<LibraryTrack, 'id'> & { trackId: string } {
  return {
    trackId: item.id,
    title: item.title,
    artist: item.artist,
    artwork: item.artwork,
    duration: item.duration || 0,
    source: item.source === 'au' ? 'au' : 'yt',
  }
}

/* Day 37 — anonymous aggregate reactions: every new favorite pings the
 * community chart once per track per session. No ids beyond the track itself. */
const reactedTracks = new Set<string>()
function sendReaction(item: MusicItem) {
  if (reactedTracks.has(item.id)) return
  reactedTracks.add(item.id)
  void fetch('/api/reactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      trackId: item.id,
      source: item.source === 'au' ? 'au' : 'yt',
      title: item.title,
      artist: item.artist,
      artwork: item.artwork || undefined,
      region: useSettings.getState().region,
    }),
  }).catch(() => {})
}

export const useLibrary = create<LibraryState>((set, get) => ({
  favorites: [],
  playlists: [],
  history: [],
  loaded: false,

  loadAll: async () => {
    try {
      const [fRes, pRes] = await Promise.all([fetch('/api/favorites'), fetch('/api/playlists')])
      const favorites = fRes.ok ? (await fRes.json()).items || [] : []
      const playlists = pRes.ok ? (await pRes.json()).playlists || [] : []
      set({ favorites, playlists, loaded: true })
      get().loadHistory()
    } catch {
      set({ loaded: true })
    }
  },

  loadHistory: async () => {
    try {
      const res = await fetch('/api/history?limit=30')
      if (res.ok) set({ history: (await res.json()).items || [] })
    } catch {}
  },

  isFavorite: (trackId) => get().favorites.some((f) => f.trackId === trackId),

  toggleFavorite: async (item) => {
    const fav = get().isFavorite(item.id)
    if (fav) {
      set((s) => ({ favorites: s.favorites.filter((f) => f.trackId !== item.id) }))
      // D58 fix — pass the item's real source. The API used to default to
      // 'yt' when omitted, so removing an Audius favorite silently deleted
      // nothing (deleteMany matched 0 rows) and the favorite resurrected on
      // the next library load ("ghost favorite").
      const src = item.source === 'au' ? 'au' : item.source === 'jm' ? 'jm' : 'yt'
      await fetch(`/api/favorites?trackId=${item.id}&source=${src}`, { method: 'DELETE' }).catch(() => {})
      // Q5.20 — unfavorite is destructive: offer a real Undo (re-favorites).
      withUndo({
        message: 'Removed from Favorites',
        description: item.title.slice(0, 48),
        undo: async () => {
          const res = await fetch('/api/favorites', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(itemToTrack(item)),
          })
          if (!res || !res.ok) throw new Error('restore failed')
          const optimistic: LibraryTrack = {
            id: `tmp-${item.id}`,
            ...itemToTrack(item),
            addedAt: new Date().toISOString(),
          }
          set((s) => ({ favorites: [optimistic, ...s.favorites.filter((f) => f.trackId !== item.id)] }))
        },
      })
    } else {
      const optimistic: LibraryTrack = {
        id: `tmp-${item.id}`,
        ...itemToTrack(item),
        addedAt: new Date().toISOString(),
      }
      set((s) => ({ favorites: [optimistic, ...s.favorites] }))
      const res = await fetch('/api/favorites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(itemToTrack(item)),
      }).catch(() => null)
      if (!res || !res.ok) {
        set((s) => ({ favorites: s.favorites.filter((f) => f.id !== optimistic.id) }))
        toast.error('Could not save favorite')
      } else {
        toast.success('Saved to Favorites', { description: item.title.slice(0, 48) })
        // Day 37 — anonymous community "loved" counter (fire-and-forget)
        sendReaction(item)
        // Auto-cache for offline when enabled in Settings
        if (useSettings.getState().autoOfflineFavorites && !useOffline.getState().isDownloaded(item.id)) {
          useOffline
            .getState()
            .download(item, item.source === 'au' ? 'au' : 'yt')
            .catch(() => {})
        }
      }
    }
  },

  refreshPlaylists: async () => {
    try {
      const res = await fetch('/api/playlists')
      if (res.ok) set({ playlists: (await res.json()).playlists || [] })
    } catch {}
  },

  createPlaylist: async (name, description, silent) => {
    try {
      const res = await fetch('/api/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description }),
      })
      if (!res.ok) throw new Error()
      const data = await res.json()
      if (!silent) toast.success(`Playlist "${name}" created`)
      get().refreshPlaylists()
      return data.id || null
    } catch {
      if (!silent) toast.error('Could not create playlist')
      return null
    }
  },

  deletePlaylist: async (id) => {
    // Q5.20 — capture the full playlist BEFORE deleting so Undo can
    // recreate it with every track, in order.
    const snapshot = await get().getPlaylistDetail(id).catch(() => null)
    const name =
      snapshot?.name || get().playlists.find((p) => p.id === id)?.name || 'Playlist'
    set((s) => ({ playlists: s.playlists.filter((p) => p.id !== id) }))
    await fetch(`/api/playlists?id=${id}`, { method: 'DELETE' }).catch(() => {})
    get().refreshPlaylists()
    if (snapshot && snapshot.items.length > 0) {
      withUndo({
        message: 'Playlist deleted',
        description: `${name} · ${snapshot.items.length} songs`,
        duration: 10000,
        undo: async () => {
          const newId = await get().createPlaylist(
            snapshot.name || name,
            snapshot.description ?? undefined,
            true
          )
          if (!newId) throw new Error('recreate failed')
          for (const it of snapshot.items) {
            await fetch(`/api/playlists/${newId}/items`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                trackId: it.trackId,
                title: it.title,
                artist: it.artist,
                artwork: it.artwork,
                duration: it.duration,
                source: it.source,
              }),
            }).catch(() => {})
          }
          await get().refreshPlaylists()
        },
      })
    } else {
      toast('Playlist deleted')
    }
  },

  addToPlaylist: async (playlistId, playlistName, item) => {
    try {
      const res = await fetch(`/api/playlists/${playlistId}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(itemToTrack(item)),
      })
      if (!res.ok) throw new Error()
      toast.success(`Added to "${playlistName}"`, { description: item.title.slice(0, 48) })
      get().refreshPlaylists()
    } catch {
      toast.error('Could not add to playlist')
    }
  },

  removeFromPlaylist: async (playlistId, itemId, item) => {
    // Q1.2 — the API now 404s when nothing was removed and reports the exact
    // count; the toast tells the truth instead of assuming success.
    try {
      const res = await fetch(`/api/playlists/${playlistId}/items?itemId=${itemId}`, {
        method: 'DELETE',
      })
      const d = (await res.json().catch(() => null)) as { removed?: number } | null
      if (!res.ok) {
        toast.error('Nothing was removed — it was already gone')
      } else {
        const n = d?.removed ?? 1
        // Q5.20 — offer a real Undo when we know the item payload (the
        // library view always passes it; older callers may not).
        if (item && n > 0) {
          withUndo({
            message: n > 1 ? `Removed ${n} songs` : 'Removed from playlist',
            description: item.title.slice(0, 48),
            undo: async () => {
              const r = await fetch(`/api/playlists/${playlistId}/items`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(itemToTrack(item)),
              })
              if (!r || !r.ok) throw new Error('restore failed')
              get().refreshPlaylists()
            },
          })
        } else {
          toast(n > 1 ? `Removed ${n} songs` : 'Removed from playlist')
        }
      }
    } catch {
      toast.error('Could not reach Dhun servers — removal not confirmed')
    }
  },

  getPlaylistDetail: async (id) => {
    try {
      const res = await fetch(`/api/playlists/${id}`)
      if (!res.ok) return null
      return (await res.json()) as PlaylistDetail
    } catch {
      return null
    }
  },

  clearHistory: async () => {
    // Q5.20 — capture the FULL server-side history before clearing so Undo
    // can restore exactly what was removed (the local view only holds 30).
    let removed = 0
    let snapshot: LibraryTrack[] = []
    try {
      const snapRes = await fetch('/api/history?limit=200')
      if (snapRes.ok) snapshot = ((await snapRes.json()) as { items?: LibraryTrack[] }).items || []
    } catch {}
    try {
      const res = await fetch('/api/history', { method: 'DELETE' })
      const d = (await res.json().catch(() => null)) as { removed?: number } | null
      removed = d?.removed ?? 0
    } catch {
      /* still clear the local view */
    }
    set({ history: [] })
    if (removed > 0 && snapshot.length > 0) {
      withUndo({
        message: `History cleared — ${removed} entries`,
        undo: async () => {
          const r = await fetch('/api/history/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: snapshot }),
          })
          if (!r || !r.ok) throw new Error('restore failed')
          get().loadHistory()
        },
      })
    } else {
      toast(removed > 0 ? `History cleared — ${removed} entries` : 'History cleared')
    }
  },
}))

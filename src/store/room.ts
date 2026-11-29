'use client'

/**
 * Q3.10 — shared listening rooms, client engine.
 *
 * Poll-synced (3 s): the host pushes its playback state, guests follow.
 * Honest boundaries, stated in the UI too:
 *  - follow is best-effort (±4 s drift tolerated; serverless-friendly polling,
 *    not sample-accurate DJing)
 *  - if a guest pauses, they stay paused until the host switches tracks
 *  - joining adopts the host's queue (shuffle/repeat off while following)
 * Identity is a self-reported device label only — no accounts, no IP.
 */

import { create } from 'zustand'
import { toast } from 'sonner'
import { usePlayer } from '@/store/player'
import { getDeviceLabel } from '@/lib/device'
import type { MusicItem } from '@/lib/types'

export interface RoomQueueItem {
  id: string
  title: string
  artist: string
  artwork: string
  duration: number
  source: string
}

export interface RoomPulse {
  id: string
  label: string
  emoji: string
  at: number
}

export interface RoomSnapshot {
  code: string
  name: string
  hostLabel: string
  queue: RoomQueueItem[]
  index: number
  position: number
  paused: boolean
  pulses: RoomPulse[]
  members: string[]
  listeners: number
  isHost: boolean
  updatedAt: string
}

type Role = 'host' | 'guest'

interface RoomState {
  code: string | null
  name: string
  hostLabel: string
  role: Role | null
  hostKey: string | null
  status: 'idle' | 'joining' | 'active' | 'error'
  error: string | null
  listeners: number
  members: string[]
  pulses: RoomPulse[]
  queue: RoomQueueItem[]
  index: number
  paused: boolean
  hydrated: boolean
  createRoom: (name: string) => Promise<boolean>
  joinRoom: (code: string) => Promise<boolean>
  leaveRoom: (opts?: { silent?: boolean }) => void
  closeRoom: () => Promise<void>
  sendPulse: (emoji: string) => void
  hydrate: () => void
  /** engine internals — exposed so the poll loop can drive the store */
  _applySnapshot: (room: RoomSnapshot) => void
  _roomGone: () => void
}

const PERSIST_KEY = 'dhun-room'
const SYNC_MS = 3000
const PULSE_TTL_MS = 2 * 60 * 1000

function persist(s: { code: string | null; role: Role | null; hostKey: string | null; name: string }) {
  try {
    if (s.code && s.role) {
      localStorage.setItem(PERSIST_KEY, JSON.stringify({ code: s.code, role: s.role, hostKey: s.hostKey, name: s.name }))
    } else {
      localStorage.removeItem(PERSIST_KEY)
    }
  } catch {
    /* storage may be unavailable — room simply won't survive a reload */
  }
}

function toMusicItem(q: RoomQueueItem): MusicItem {
  return {
    id: q.id,
    title: q.title,
    artist: q.artist,
    artwork: q.artwork || '',
    duration: q.duration || 0,
    source: (q.source === 'au' || q.source === 'jm' ? q.source : 'yt') as MusicItem['source'],
  }
}

// ---- poll engine (module scope: one loop per page) --------------------------

let timer: ReturnType<typeof setInterval> | null = null
let lastQueueKey = ''
let lastFollowedIndex = -1
let syncing = false

function startLoop() {
  if (timer) return
  timer = setInterval(() => void tick(), SYNC_MS)
}

function stopLoop() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

async function tick() {
  const s = useRoom.getState()
  if (!s.code || s.role !== 'guest' && s.role !== 'host') return
  if (typeof document !== 'undefined' && document.hidden) return // save battery
  if (syncing) return
  syncing = true
  try {
    const body: Record<string, unknown> = { label: getDeviceLabel() }
    if (s.role === 'host') {
      const p = usePlayer.getState()
      body.hostKey = s.hostKey
      body.index = p.index
      body.position = p.position
      body.paused = !p.isPlaying && !p.isBuffering
      const key = p.queue.slice(0, 100).map((q) => q.id).join(',')
      if (key !== lastQueueKey) {
        body.queue = p.queue.slice(0, 100).map((q) => ({
          id: q.id,
          title: q.title,
          artist: q.artist,
          artwork: q.artwork || '',
          duration: q.duration || 0,
          source: q.source || 'yt',
        }))
        lastQueueKey = key
      }
    }
    const res = await fetch(`/api/rooms/${s.code}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (res.status === 404) {
      useRoom.getState()._roomGone()
      return
    }
    if (!res.ok) return // transient — next tick retries
    const d = (await res.json()) as { room: RoomSnapshot }
    useRoom.getState()._applySnapshot(d.room)
    if (s.role === 'guest') followHost(d.room)
  } catch {
    /* network hiccup — next tick retries */
  } finally {
    syncing = false
  }
}

/** Guest follow rules — see the file header for the honest contract. */
function followHost(room: RoomSnapshot) {
  if (room.queue.length === 0) return
  const p = usePlayer.getState()
  const roomTrack = room.queue[room.index]
  if (!roomTrack) return
  const target = room.paused
    ? room.position
    : room.position + Math.max(0, (Date.now() - new Date(room.updatedAt).getTime()) / 1000)

  const indexChanged = room.index !== lastFollowedIndex
  if (lastFollowedIndex === -1) {
    // First snapshot after joining — align silently, don't fight the adopt below.
    if (p.queue[p.index]?.id !== roomTrack.id) {
      lastFollowedIndex = room.index
      p.resumeHandoff({
        items: room.queue.map(toMusicItem),
        index: room.index,
        position: room.paused ? room.position : Math.min(target, roomTrack.duration || target),
        shuffle: false,
        repeat: 'off',
      })
      return
    }
  }
  lastFollowedIndex = room.index

  const current = p.queue[p.index]
  if (indexChanged || current?.id !== roomTrack.id) {
    // Host switched tracks — pull everyone along.
    p.resumeHandoff({
      items: room.queue.map(toMusicItem),
      index: room.index,
      position: room.paused ? room.position : Math.min(target, roomTrack.duration || target),
      shuffle: false,
      repeat: 'off',
    })
    return
  }
  if (room.paused) {
    if (p.isPlaying) p.togglePlay() // host paused → everyone pauses
    return
  }
  if (p.isPlaying || p.isBuffering) {
    if (Math.abs(p.position - target) > 4) p.seek(target) // drift correction
  }
  // Guest paused deliberately → we leave them be until the next track change.
}

// ---- store ------------------------------------------------------------------

export const useRoom = create<RoomState>((set, get) => ({
  code: null,
  name: '',
  hostLabel: '',
  role: null,
  hostKey: null,
  status: 'idle',
  error: null,
  listeners: 1,
  members: [],
  pulses: [],
  queue: [],
  index: 0,
  paused: true,
  hydrated: false,

  hydrate: () => {
    if (get().hydrated) return
    set({ hydrated: true })
    try {
      const raw = localStorage.getItem(PERSIST_KEY)
      if (!raw) return
      const saved = JSON.parse(raw) as { code?: string; role?: Role; hostKey?: string; name?: string }
      if (!saved.code || (saved.role !== 'host' && saved.role !== 'guest')) return
      set({
        code: saved.code,
        role: saved.role,
        hostKey: saved.hostKey ?? null,
        name: saved.name ?? 'Listening room',
        status: 'active',
        error: null,
      })
      lastQueueKey = ''
      lastFollowedIndex = -1
      startLoop()
    } catch {
      /* corrupt state — ignore */
    }
  },

  createRoom: async (name) => {
    set({ status: 'joining', error: null })
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, label: getDeviceLabel() }),
      })
      const d = await res.json()
      if (!res.ok) {
        set({ status: get().code ? 'active' : 'idle', error: d.error || 'Could not create the room' })
        return false
      }
      lastQueueKey = ''
      lastFollowedIndex = -1
      set({
        code: d.code,
        role: 'host',
        hostKey: d.hostKey,
        name: d.room?.name || name,
        status: 'active',
        error: null,
        listeners: 1,
        pulses: [],
        queue: [],
        index: 0,
        paused: true,
      })
      persist({ code: d.code, role: 'host', hostKey: d.hostKey, name: d.room?.name || name })
      startLoop()
      return true
    } catch {
      set({ status: get().code ? 'active' : 'idle', error: 'Network problem — try again' })
      return false
    }
  },

  joinRoom: async (codeRaw) => {
    const code = codeRaw.trim().toUpperCase()
    if (!/^[A-Z0-9]{4,8}$/.test(code)) {
      set({ error: 'Enter the 6-character room code' })
      return false
    }
    set({ status: 'joining', error: null })
    try {
      const peek = await fetch(`/api/rooms/${encodeURIComponent(code)}`)
      const peeked = await peek.json()
      if (!peek.ok) {
        set({ status: get().code ? 'active' : 'idle', error: peeked.error || 'That room is not available' })
        return false
      }
      lastQueueKey = ''
      lastFollowedIndex = -1
      set({
        code: peeked.room.code,
        role: 'guest',
        hostKey: null,
        name: peeked.room.name,
        hostLabel: peeked.room.hostLabel,
        status: 'active',
        error: null,
        listeners: peeked.room.listeners,
        pulses: [],
        queue: [],
        index: 0,
        paused: true,
      })
      persist({ code: peeked.room.code, role: 'guest', hostKey: null, name: peeked.room.name })
      startLoop()
      void tick() // adopt the host queue immediately
      return true
    } catch {
      set({ status: get().code ? 'active' : 'idle', error: 'Network problem — try again' })
      return false
    }
  },

  leaveRoom: (opts) => {
    const wasHost = get().role === 'host'
    stopLoop()
    lastQueueKey = ''
    lastFollowedIndex = -1
    set({ code: null, role: null, status: 'idle', error: null, pulses: [], queue: [], listeners: 1 })
    persist({ code: null, role: null, hostKey: null, name: '' })
    if (!opts?.silent) {
      toast(wasHost ? 'You left the room (it stays open for guests)' : 'You left the listening room')
    }
  },

  closeRoom: async () => {
    const { code, hostKey } = get()
    if (!code || !hostKey) return
    try {
      await fetch(`/api/rooms/${code}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostKey }),
      })
    } catch {
      /* best-effort — the room expires on its own after 3 h idle */
    }
    get().leaveRoom({ silent: true })
    toast.success('Room closed for everyone')
  },

  sendPulse: (emoji) => {
    const { code, pulses } = get()
    if (!code) return
    const optimistic: RoomPulse = { id: `local-${Date.now()}`, label: getDeviceLabel(), emoji, at: Date.now() }
    set({ pulses: [...pulses.slice(-40), optimistic] })
    void fetch(`/api/rooms/${code}/pulse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emoji, label: getDeviceLabel() }),
    }).catch(() => {})
  },

  _applySnapshot: (room) => {
    const now = Date.now()
    const merged = [...room.pulses, ...get().pulses.filter((p) => p.id.startsWith('local-') && now - p.at < 2500)]
    set({
      name: room.name,
      hostLabel: room.hostLabel,
      listeners: room.listeners,
      members: room.members,
      pulses: merged.filter((p) => now - p.at < PULSE_TTL_MS).slice(-50),
      queue: room.queue,
      index: room.index,
      paused: room.paused,
    })
  },

  _roomGone: () => {
    stopLoop()
    const wasHost = get().role === 'host'
    set({
      code: null,
      role: null,
      status: 'idle',
      error: null,
      pulses: [],
      queue: [],
      listeners: 1,
    })
    persist({ code: null, role: null, hostKey: null, name: '' })
    toast(wasHost ? 'Your room ended after 3 hours of quiet' : 'The room ended — the host closed it or it timed out')
  },
}))

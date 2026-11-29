import { NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/lib/api'
import { db } from '@/lib/db'
import { ensureNewTables } from '@/lib/db-bootstrap'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Q3.10 — the room heartbeat. One endpoint serves both roles:
 *  - Host: body carries hostKey + index/position/paused (and queue when it
 *    changed) → the server stores the canonical playback state.
 *  - Guest: body carries just a label → presence update + full state read.
 * The response always includes the freshest state + recent pulses + listener
 * count, so a single 3 s poll keeps everyone in sync. All JSON blobs are
 * sanitized and pruned server-side (pulses > 2 min, members > 5 min idle).
 */

const MAX_BODY = 128 * 1024 // queue push (≤100 tracks) rides on the same endpoint
const MAX_QUEUE_ITEMS = 100
const PULSE_TTL_MS = 2 * 60 * 1000
const MEMBER_TTL_MS = 5 * 60 * 1000
const PRESENCE_WINDOW_MS = 90 * 1000
const MAX_PULSES = 50
const MAX_MEMBERS = 50
const MAX_LABEL = 24

interface Pulse {
  id: string
  label: string
  emoji: string
  at: number
}

function clean(v: unknown, cap: number): string {
  return typeof v === 'string' ? v.trim().slice(0, cap) : ''
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function sanitizeQueue(raw: unknown): { id: string; title: string; artist: string; artwork: string; duration: number; source: string }[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: { id: string; title: string; artist: string; artwork: string; duration: number; source: string }[] = []
  for (const it of raw.slice(0, MAX_QUEUE_ITEMS)) {
    if (!it || typeof it !== 'object') continue
    const r = it as Record<string, unknown>
    const id = clean(r.id, 64)
    const title = clean(r.title, 140)
    if (!id || !title) continue
    const key = `${clean(r.source, 4) || 'yt'}:${id}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      id,
      title,
      artist: clean(r.artist, 120) || 'Unknown artist',
      artwork: clean(r.artwork, 300),
      duration: typeof r.duration === 'number' && Number.isFinite(r.duration) ? Math.max(0, Math.round(r.duration)) : 0,
      source: ['yt', 'au', 'jm'].includes(String(r.source)) ? String(r.source) : 'yt',
    })
  }
  return out
}

// POST /api/rooms/<code>/sync
export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    if (!(await ensureNewTables())) {
      return apiError('Storage warming up — retry shortly', {
        status: 503,
        code: 'storage-warming-up',
        retryable: true,
      })
    }
    const { code } = await params
    const raw = await req.text()
    if (raw.length > MAX_BODY) {
      return apiError('Payload too large', { status: 413 })
    }
    let body: Record<string, unknown> = {}
    try {
      body = JSON.parse(raw || '{}')
    } catch {
      return apiError('Invalid JSON', { status: 400 })
    }
    const room = await db.listenRoom.findUnique({ where: { code: code.toUpperCase().slice(0, 12) } })
    if (!room) {
      return apiError('That room has ended — ask the host for a fresh code', { status: 404, gone: true })
    }

    const label = clean(body.label, MAX_LABEL) || 'A listener'
    const now = Date.now()
    const isHost = typeof body.hostKey === 'string' && body.hostKey === room.hostKey

    // Build updated presence (pruned) regardless of role.
    const members = parseJson<Record<string, number>>(room.members, {})
    members[label] = now
    for (const [k, ms] of Object.entries(members)) {
      if (now - ms > MEMBER_TTL_MS) delete members[k]
    }
    const cappedMembers: Record<string, number> = {}
    Object.entries(members)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_MEMBERS)
      .forEach(([k, v]) => (cappedMembers[k] = v))

    // Prune pulses on read/write.
    const pulses = parseJson<Pulse[]>(room.pulses, []).filter((p) => now - p.at < PULSE_TTL_MS)

    const data: Record<string, unknown> = {
      members: JSON.stringify(cappedMembers),
      pulses: JSON.stringify(pulses.slice(-MAX_PULSES)),
    }
    if (isHost) {
      if (body.queue !== undefined) data.queue = JSON.stringify(sanitizeQueue(body.queue))
      if (typeof body.index === 'number' && Number.isFinite(body.index)) data.trackIndex = Math.max(0, Math.round(body.index))
      if (typeof body.position === 'number' && Number.isFinite(body.position)) data.position = Math.max(0, body.position)
      if (typeof body.paused === 'boolean') data.paused = body.paused
    }

    const updated = await db.listenRoom.update({ where: { id: room.id }, data })

    const freshQueue = parseJson<ReturnType<typeof sanitizeQueue>>(updated.queue, [])
    const freshPulses = parseJson<Pulse[]>(updated.pulses, []).filter((p) => now - p.at < PULSE_TTL_MS)
    const freshMembers = parseJson<Record<string, number>>(updated.members, {})
    const listeners = Object.values(freshMembers).filter((ms) => now - ms < PRESENCE_WINDOW_MS).length

    return NextResponse.json({
      room: {
        code: updated.code,
        name: updated.name,
        hostLabel: updated.hostLabel,
        queue: freshQueue,
        index: freshQueue.length > 0 ? Math.min(updated.trackIndex, freshQueue.length - 1) : 0,
        position: updated.position,
        paused: updated.paused,
        pulses: freshPulses,
        members: Object.keys(freshMembers).slice(0, 12),
        listeners: Math.max(listeners, 1),
        isHost,
        updatedAt: updated.updatedAt.toISOString(),
      },
    })
  } catch (err) {
    console.error('[room-sync] failed:', err)
    return apiError('Room sync failed', { status: 500 })
  }
}

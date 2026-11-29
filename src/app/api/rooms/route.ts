import { NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/lib/api'
import { db } from '@/lib/db'
import { ensureNewTables } from '@/lib/db-bootstrap'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Q3.10 — shared listening rooms (ephemeral, anonymous, poll-synced).
 * Create: anyone can open a room with a 6-char code. The create response
 * carries a one-time hostKey — only the device that stores it can push
 * playback state. No accounts, no IP, no cookies stored.
 */

const MAX_BODY = 512
const ROOM_TTL_MS = 3 * 60 * 60 * 1000 // 3 h idle → pruned
const MAX_ROOMS = 60
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

function clean(v: unknown, cap: number): string {
  return typeof v === 'string' ? v.trim().slice(0, cap) : ''
}

function randomCode(len: number): string {
  const bytes = new Uint8Array(len)
  crypto.getRandomValues(bytes)
  let out = ''
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length]
  return out
}

/** Prune expired rooms + enforce the room cap (oldest first). */
async function housekeep(): Promise<void> {
  try {
    await db.listenRoom.deleteMany({ where: { updatedAt: { lt: new Date(Date.now() - ROOM_TTL_MS) } } })
    const count = await db.listenRoom.count()
    if (count > MAX_ROOMS) {
      const old = await db.listenRoom.findMany({
        orderBy: { updatedAt: 'asc' },
        take: count - MAX_ROOMS,
        select: { id: true },
      })
      await db.listenRoom.deleteMany({ where: { id: { in: old.map((r) => r.id) } } })
    }
  } catch {
    /* housekeeping is best-effort */
  }
}

// POST /api/rooms { name?, label? } → { code, hostKey, room }
export async function POST(req: NextRequest) {
  try {
    if (!(await ensureNewTables())) {
      return apiError('Storage warming up — retry shortly', {
        status: 503,
        code: 'storage-warming-up',
        retryable: true,
      })
    }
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
    const name = clean(body.name, 60) || 'Listening room'
    const hostLabel = clean(body.label, 60) || 'Host'

    await housekeep()

    // Retry a couple of times in the (unlikely) event of a code collision.
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = randomCode(6)
      const hostKey = randomCode(24)
      try {
        const room = await db.listenRoom.create({
          data: { code, name, hostLabel, hostKey },
        })
        return NextResponse.json({
          code: room.code,
          hostKey,
          room: { code: room.code, name: room.name, hostLabel: room.hostLabel },
        })
      } catch (e) {
        const isCollision = String((e as { code?: string }).code).startsWith('P2')
        if (!isCollision) throw e
      }
    }
    return apiError('Could not allocate a room code — try again', { status: 500 })
  } catch {
    return apiError('Could not create the room', { status: 500 })
  }
}

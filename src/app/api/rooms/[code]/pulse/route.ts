import { NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/lib/api'
import { db } from '@/lib/db'
import { ensureNewTables } from '@/lib/db-bootstrap'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Q3.10 — room emoji pulses ("reactions"). Fire-and-forget: appends a tiny
 * { id, label, emoji, at } record that all listeners see for up to 2 min.
 * Emoji whitelist keeps the payload honest; no identity is recorded.
 */

const MAX_BODY = 256
const PULSE_TTL_MS = 2 * 60 * 1000
const MAX_PULSES = 50
const MAX_LABEL = 24
const ALLOWED_EMOJI = new Set(['❤️', '🔥', '👏', '😍', '😂', '😮'])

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

// POST /api/rooms/<code>/pulse { label, emoji } → { ok: true }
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
    const emoji = clean(body.emoji, 8)
    if (!ALLOWED_EMOJI.has(emoji)) {
      return apiError('Unsupported emoji', { status: 400 })
    }
    const room = await db.listenRoom.findUnique({ where: { code: code.toUpperCase().slice(0, 12) } })
    if (!room) {
      return apiError('That room has ended', { status: 404, gone: true })
    }
    const now = Date.now()
    const pulses = parseJson<{ id: string; label: string; emoji: string; at: number }[]>(room.pulses, [])
      .filter((p) => now - p.at < PULSE_TTL_MS)
    pulses.push({ id: `${now}-${Math.floor(Math.random() * 1e6)}`, label: clean(body.label, MAX_LABEL) || 'A listener', emoji, at: now })

    // Touch members too — reacting means you're listening.
    const members = parseJson<Record<string, number>>(room.members, {})
    members[clean(body.label, MAX_LABEL) || 'A listener'] = now

    await db.listenRoom.update({
      where: { id: room.id },
      data: { pulses: JSON.stringify(pulses.slice(-MAX_PULSES)), members: JSON.stringify(members) },
    })
    return NextResponse.json({ ok: true, recorded: 1 })
  } catch {
    return NextResponse.json({ ok: false }, { status: 200 }) // pulses are best-effort
  }
}

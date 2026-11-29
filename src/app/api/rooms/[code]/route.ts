import { NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/lib/api'
import { db } from '@/lib/db'
import { ensureNewTables } from '@/lib/db-bootstrap'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Q3.10 — room peek + close.
 * GET  /api/rooms/<code>   → honest preview before joining (no presence write).
 * DELETE /api/rooms/<code> → host closes the room (requires hostKey).
 */

const MAX_BODY = 256
const PRESENCE_WINDOW_MS = 90 * 1000

function parseMembers(raw: string): Record<string, number> {
  try {
    const m = JSON.parse(raw)
    return m && typeof m === 'object' ? (m as Record<string, number>) : {}
  } catch {
    return {}
  }
}

// GET /api/rooms/<code> → { room | gone }
export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    if (!(await ensureNewTables())) {
      return apiError('Storage warming up — retry shortly', {
        status: 503,
        code: 'storage-warming-up',
        retryable: true,
      })
    }
    const { code } = await params
    const room = await db.listenRoom.findUnique({ where: { code: code.toUpperCase().slice(0, 12) } })
    if (!room) {
      return apiError('That room has ended — ask the host for a fresh code', {
        status: 404,
        gone: true,
      })
    }
    const members = parseMembers(room.members)
    const now = Date.now()
    const listeners = Object.values(members).filter((ms) => now - ms < PRESENCE_WINDOW_MS).length
    return NextResponse.json({
      room: {
        code: room.code,
        name: room.name,
        hostLabel: room.hostLabel,
        listeners: Math.max(listeners, 1), // the host is always listening
        updatedAt: room.updatedAt.toISOString(),
      },
    })
  } catch {
    return apiError('Could not read the room', { status: 500 })
  }
}

// DELETE /api/rooms/<code> { hostKey } → { removed: 1 }
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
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
    const hostKey = typeof body.hostKey === 'string' ? body.hostKey : ''
    const room = await db.listenRoom.findUnique({ where: { code: code.toUpperCase().slice(0, 12) } })
    if (!room) {
      return apiError('Room not found (it may have already ended)', { status: 404, removed: 0 })
    }
    if (room.hostKey !== hostKey) {
      return apiError('Only the host can close the room', { status: 403, removed: 0 })
    }
    await db.listenRoom.delete({ where: { id: room.id } })
    return NextResponse.json({ removed: 1 })
  } catch {
    return apiError('Could not close the room', { status: 500 })
  }
}

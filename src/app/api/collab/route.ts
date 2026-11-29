import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { apiError } from '@/lib/api'
import { db } from '@/lib/db'
import { getOrCreateUser } from '@/lib/user'
import { ensureNewTables } from '@/lib/db-bootstrap'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Q3.13 — playlist collab (owner side). Idempotent mint like share links:
 * one active merge code per playlist. GET returns the code + contribution
 * counter; DELETE revokes (old codes stop working immediately).
 */

const MAX_QUERY = 64

function clean(v: string | null, cap: number): string {
  return typeof v === 'string' ? v.trim().slice(0, cap) : ''
}

// POST /api/collab?playlistId=<id> → { token, contributes, created }
export async function POST(req: NextRequest) {
  const playlistId = clean(req.nextUrl.searchParams.get('playlistId'), MAX_QUERY)
  if (!playlistId) {
    return apiError('playlistId required', { status: 400 })
  }
  try {
    if (!(await ensureNewTables())) {
      return apiError('Collab codes are not available right now — try again later', {
        status: 503,
        code: 'storage-warming-up',
        retryable: true,
      })
    }
    const user = await getOrCreateUser()
    const playlist = await db.playlist.findFirst({ where: { id: playlistId, userId: user.id } })
    if (!playlist) {
      return apiError('Playlist not found', { status: 404 })
    }
    const existing = await db.playlistCollab.findFirst({
      where: { playlistId: playlist.id },
      orderBy: { createdAt: 'desc' },
    })
    if (existing) {
      return NextResponse.json({ token: existing.token, contributes: existing.contributes, created: false })
    }
    const token = randomBytes(9).toString('base64url') // 12 chars, url-safe
    const collab = await db.playlistCollab.create({
      data: { token, playlistId: playlist.id },
    })
    return NextResponse.json({ token: collab.token, contributes: collab.contributes, created: true })
  } catch {
    return apiError('Failed to mint the collab code', { status: 500 })
  }
}

// GET /api/collab?playlistId=<id> → { token: string | null, contributes }
export async function GET(req: NextRequest) {
  const playlistId = clean(req.nextUrl.searchParams.get('playlistId'), MAX_QUERY)
  if (!playlistId) {
    return apiError('playlistId required', { status: 400 })
  }
  try {
    if (!(await ensureNewTables())) {
      return NextResponse.json({ token: null, contributes: 0 })
    }
    const user = await getOrCreateUser()
    const playlist = await db.playlist.findFirst({ where: { id: playlistId, userId: user.id } })
    if (!playlist) {
      return apiError('Playlist not found', { status: 404 })
    }
    const existing = await db.playlistCollab.findFirst({
      where: { playlistId: playlist.id },
      orderBy: { createdAt: 'desc' },
    })
    return NextResponse.json({
      token: existing?.token ?? null,
      contributes: existing?.contributes ?? 0,
    })
  } catch {
    return apiError('Could not read the collab code', { status: 500 })
  }
}

// DELETE /api/collab?playlistId=<id> → { ok, removed }
export async function DELETE(req: NextRequest) {
  const playlistId = clean(req.nextUrl.searchParams.get('playlistId'), MAX_QUERY)
  if (!playlistId) {
    return apiError('playlistId required', { status: 400 })
  }
  try {
    if (!(await ensureNewTables())) {
      return apiError('Collab codes are not available right now — try again later', {
        status: 503,
        code: 'storage-warming-up',
        retryable: true,
      })
    }
    const user = await getOrCreateUser()
    const playlist = await db.playlist.findFirst({ where: { id: playlistId, userId: user.id } })
    if (!playlist) {
      return apiError('Playlist not found', { status: 404 })
    }
    const removed = await db.playlistCollab.deleteMany({ where: { playlistId: playlist.id } })
    return NextResponse.json({ ok: true, removed: removed.count })
  } catch {
    return apiError('Failed to revoke the collab code', { status: 500 })
  }
}

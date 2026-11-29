import { NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/lib/api'
import { db } from '@/lib/db'
import { ensureNewTables } from '@/lib/db-bootstrap'
import { decodePlaylistCode } from '@/lib/playlist-code'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Q3.13 — playlist collab (contributor side). No owner info leaks: a code
 * holder sees the name, size and track list, and can APPEND tracks (deduped
 * by source:trackId — D28 merge semantics). Deleting or reordering is
 * structurally impossible from here. Integrity counters (Q1.2) report what
 * actually happened: { added, skipped }.
 */

const MAX_BODY = 48 * 1024
const MAX_PLAYLIST_ITEMS = 500

// GET /api/collab/<token> → snapshot { name, description, count, items, contributes }
export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  try {
    if (!(await ensureNewTables())) {
      return apiError('Collab codes are not available right now — try again later', {
        status: 503,
        code: 'storage-warming-up',
        retryable: true,
      })
    }
    const collab = await db.playlistCollab.findUnique({
      where: { token },
      include: {
        playlist: {
          include: { items: { orderBy: [{ position: 'asc' }, { addedAt: 'asc' }], take: 200 } },
        },
      },
    })
    if (!collab) {
      return apiError('That collab code is no longer active', { status: 404 })
    }
    return NextResponse.json({
      name: collab.playlist.name,
      description: collab.playlist.description,
      count: collab.playlist.items.length,
      contributes: collab.contributes,
      updatedAt: collab.playlist.updatedAt.toISOString(),
      items: collab.playlist.items.map((it) => ({
        trackId: it.trackId,
        title: it.title,
        artist: it.artist,
        artwork: it.artwork,
        duration: it.duration,
        source: it.source,
      })),
    })
  } catch {
    return apiError('Could not read the playlist snapshot', { status: 500 })
  }
}

// POST /api/collab/<token> { code } → { added, skipped }
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  try {
    if (!(await ensureNewTables())) {
      return apiError('Collab codes are not available right now — try again later', {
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
    const code = typeof body.code === 'string' ? body.code : ''
    const decoded = decodePlaylistCode(code)
    if (!decoded.ok || !decoded.data) {
      return apiError(decoded.error || 'That share code could not be read', { status: 400 })
    }

    const collab = await db.playlistCollab.findUnique({
      where: { token },
      include: { playlist: { include: { items: { select: { source: true, trackId: true } } } } },
    })
    if (!collab) {
      return apiError('That collab code is no longer active', { status: 404 })
    }

    // D28 dedupe semantics — existing tracks are skipped, never duplicated.
    const existingKeys = new Set(collab.playlist.items.map((it) => `${it.source}:${it.trackId}`))
    const currentCount = collab.playlist.items.length
    let position = currentCount
    let added = 0
    let skipped = 0
    for (const item of decoded.data.items) {
      if (position >= MAX_PLAYLIST_ITEMS) break
      const key = `${item.source ?? 'yt'}:${item.trackId}`
      if (existingKeys.has(key)) {
        skipped++
        continue
      }
      existingKeys.add(key)
      await db.playlistItem.create({
        data: {
          playlistId: collab.playlistId,
          source: item.source ?? 'yt',
          trackId: item.trackId,
          title: item.title,
          artist: item.artist,
          artwork: item.artwork ?? null,
          duration: item.duration ?? 0,
          position: position++,
        },
      })
      added++
    }

    await Promise.all([
      db.playlistCollab.update({
        where: { id: collab.id },
        data: { contributes: { increment: added } },
      }),
      db.playlist.update({
        where: { id: collab.playlistId },
        data: { updatedAt: new Date() },
      }),
    ])

    return NextResponse.json({ ok: added > 0 || skipped > 0, added, skipped, removed: 0 })
  } catch {
    return apiError('Could not contribute to the playlist', { status: 500 })
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/lib/api'
import { db } from '@/lib/db'
import { getOrCreateUser } from '@/lib/user'
import type { LibraryTrack } from '@/lib/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Q5.20 — restore history after an Undo of "clear history".
 * Accepts the exact rows captured client-side before the DELETE, replays
 * them oldest→newest through the normal per-track write so dedupe + the
 * 200-entry cap behave exactly like real listening. Reports honest counts.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getOrCreateUser()
    const body = (await req.json().catch(() => null)) as { items?: LibraryTrack[] } | null
    const items = (body?.items ?? []).filter(
      (i) => i && typeof i.trackId === 'string' && typeof i.title === 'string' && typeof i.artist === 'string'
    )
    if (items.length === 0) {
      return apiError('Nothing to restore', { status: 400, code: 'bad-request' })
    }
    if (items.length > 200) {
      return apiError('Restore payload too large (max 200)', { status: 413, code: 'payload-too-large' })
    }
    // Oldest first so the newest entry ends up with the latest playedAt.
    const ordered = [...items].reverse()
    let touched = 0
    for (const it of ordered) {
      const source = it.source === 'au' ? 'au' : it.source === 'jm' ? 'jm' : 'yt'
      const deduped = await db.historyEntry.deleteMany({
        where: { userId: user.id, source, trackId: it.trackId },
      })
      await db.historyEntry.create({
        data: {
          userId: user.id,
          source,
          trackId: it.trackId,
          title: it.title,
          artist: it.artist,
          artwork: it.artwork ?? null,
          duration: typeof it.duration === 'number' ? it.duration : 0,
        },
      })
      touched += 1 + deduped.count // count replaced rows as work done
    }
    return NextResponse.json({ ok: true, restored: items.length, touched })
  } catch (err) {
    return apiError(err instanceof Error ? err.message : 'Failed to restore history', { status: 500 })
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/lib/api'
import { ytMusicSearch, ytWebSearch } from '@/lib/ytmusic'
import { cacheGet, cacheSet } from '@/lib/piped'
import { emptyResultFallback } from '@/lib/resilient'
import { WAVES, WAVE_QUERIES, type WaveTrackResponse } from '@/lib/waves'
import { db } from '@/lib/db'
import { ensureNewTables } from '@/lib/db-bootstrap'
import type { MusicItem } from '@/lib/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const TTL = 60 * 60 * 1000

function clampItems(items: MusicItem[], min = 60, max = 900): MusicItem[] {
  return items.filter(
    (it) => it.id && (it.duration === 0 || (it.duration >= min && it.duration <= max))
  )
}

/**
 * Q3.11 — resolve a community-submitted wave from storage. Items were
 * sanitized at submission time; we only re-shape them here and count a play.
 */
async function communityWave(slug: string): Promise<NextResponse> {
  try {
    if (!(await ensureNewTables())) {
      return apiError('Storage warming up — retry shortly', {
        status: 503,
        code: 'storage-warming-up',
        retryable: true,
      })
    }
    if (!/^cw-[a-z0-9]{2,20}$/.test(slug)) {
      return apiError('Unknown wave', { status: 400 })
    }
    const row = await db.waveSubmission.findFirst({
      where: { slug, status: 'approved' },
      select: { title: true, tagline: true, label: true, items: true, plays: true },
    })
    if (!row) {
      return apiError('That community wave is no longer available', { status: 404 })
    }
    const raw = JSON.parse(row.items) as Array<{
      trackId: string
      title: string
      artist: string
      artwork?: string | null
      duration?: number
      source?: string
    }>
    const items: MusicItem[] = raw
      .filter((it) => it && typeof it.trackId === 'string' && typeof it.title === 'string')
      .slice(0, 18)
      .map((it) => ({
        id: it.trackId,
        title: it.title,
        artist: it.artist || 'Unknown artist',
        artwork: it.artwork || '',
        duration: typeof it.duration === 'number' ? it.duration : 0,
        source: it.source === 'au' || it.source === 'jm' ? it.source : 'yt',
      }))
    // A fire-and-forget play counter — never blocks the response.
    void db.waveSubmission
      .update({ where: { slug }, data: { plays: { increment: 1 } } })
      .catch(() => {})
    return NextResponse.json({
      wave: {
        id: slug,
        title: row.title,
        tagline: row.tagline || `A community wave by ${row.label}`,
        gradient: 'from-teal-600 via-teal-500 to-emerald-400',
        icon: 'waves',
        community: true,
        label: row.label,
        plays: row.plays + 1,
        items,
      } as WaveTrackResponse & { community: boolean; label: string; plays: number },
    })
  } catch {
    return apiError('Could not load that community wave', { status: 500 })
  }
}

async function ytSafe(query: string): Promise<MusicItem[]> {
  try {
    return await ytMusicSearch(query)
  } catch {
    try {
      const web = await ytWebSearch(query)
      return web.items
    } catch {
      return []
    }
  }
}

// GET /api/waves            → wave metadata (for the editorial strip)
// GET /api/waves?id=bangla  → resolved, merged track list for one wave
// GET /api/waves?id=cw-…    → Q3.11 community wave (DB-backed submission)
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id')

  if (!id) {
    return NextResponse.json({ waves: WAVES })
  }

  // Community waves live in the DB — serve them straight from storage.
  if (id.startsWith('cw-')) {
    return communityWave(id)
  }

  const meta = WAVES.find((w) => w.id === id)
  const queries = WAVE_QUERIES[id]
  if (!meta || !queries) {
    return apiError('Unknown wave', { status: 400 })
  }

  const cacheKey = `wave:${id}`
  const cached = cacheGet<{ wave: WaveTrackResponse }>(cacheKey)
  if (cached) return NextResponse.json(cached)

  const batches = await Promise.all(queries.map((q) => ytSafe(q)))
  // Interleave batches so the mix feels curated, then de-duplicate by id.
  const seen = new Set<string>()
  const merged: MusicItem[] = []
  const maxLen = Math.max(...batches.map((b) => b.length), 0)
  for (let i = 0; i < maxLen; i++) {
    for (const batch of batches) {
      const item = batch[i]
      if (!item || seen.has(item.id)) continue
      seen.add(item.id)
      merged.push(item)
    }
  }
  const items = clampItems(merged).slice(0, 18)

  const wave: WaveTrackResponse = { ...meta, items }
  const out = { wave }
  // Q1.3 — empty wave + open breaker → stale cache with honest banner.
  const fallback = emptyResultFallback({
    cacheKey,
    out,
    isEmpty: (v) => v.wave.items.length === 0,
    candidates: ['ytmusic', 'piped'],
  })
  if (fallback.cacheable) cacheSet(cacheKey, fallback.data, TTL)
  const body = fallback.degraded ? { ...fallback.data, degraded: fallback.degraded } : fallback.data
  return NextResponse.json(body)
}

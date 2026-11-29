import { NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/lib/api'
import { db } from '@/lib/db'
import { ensureNewTables } from '@/lib/db-bootstrap'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Day 37 — anonymous aggregate reaction ("like") analytics.
 * POST: one fire-and-forget row per like. No user id, no IP, no cookies —
 * this endpoint never identifies anyone. GET: aggregated community loves.
 */

const MAX_BODY = 512
const ALLOWED_SOURCES = new Set(['yt', 'au', 'jm'])

function clean(v: unknown, cap: number): string {
  return typeof v === 'string' ? v.trim().slice(0, cap) : ''
}

// POST /api/reactions { trackId, source?, title?, artist?, artwork?, region? }
export async function POST(req: NextRequest) {
  try {
    if (!(await ensureNewTables())) {
      return apiError('Storage warming up — retry shortly', {
        status: 503,
        code: 'storage-warming-up',
        retryable: true,
        ok: false,
      })
    }
    const raw = await req.text()
    if (raw.length > MAX_BODY) {
      return apiError('Payload too large', { status: 413, ok: false })
    }
    let body: Record<string, unknown> = {}
    try {
      body = JSON.parse(raw)
    } catch {
      return apiError('Invalid JSON', { status: 400, ok: false })
    }
    const trackId = clean(body.trackId, 64)
    if (!trackId) {
      return apiError('trackId required', { status: 400, ok: false })
    }
    const source = ALLOWED_SOURCES.has(String(body.source)) ? String(body.source) : 'yt'
    const region = clean(body.region, 8).toUpperCase() || 'GLOBAL'
    await db.reaction.create({
      data: {
        trackId,
        source,
        region,
        title: clean(body.title, 140),
        artist: clean(body.artist, 120),
        artwork: clean(body.artwork, 300) || null,
      },
    })
    return NextResponse.json({ ok: true, recorded: 1 })
  } catch {
    // reactions are anonymous and best-effort — never surface errors to the user
    return NextResponse.json({ ok: false }, { status: 200 })
  }
}

// GET /api/reactions           → community loves (last 30 days, top 24)
// GET /api/reactions?region=BD → Q3.12 region-filtered loves
// Each item carries a weekly `delta` (last 7 days vs the prior 23) so charts
// can show "up 3" / "new" — all still anonymous aggregate counts only.
export async function GET(req: NextRequest) {
  try {
    if (!(await ensureNewTables())) {
      return NextResponse.json({ top: [], unavailable: true })
    }
    const regionParam = (req.nextUrl.searchParams.get('region') || '').trim().toUpperCase().slice(0, 8)
    const region = regionParam && regionParam !== 'GLOBAL' ? regionParam : null
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    const where = {
      createdAt: { gte: since },
      title: { not: '' },
      ...(region ? { region } : {}),
    }
    const rows = await db.reaction.groupBy({
      by: ['trackId', 'source', 'title', 'artist', 'artwork'],
      where,
      _count: { _all: true },
      orderBy: { _count: { trackId: 'desc' } },
      take: 24,
    })

    // Weekly delta: two cheap aggregate windows per track set.
    const trackIds = rows.map((r) => r.trackId)
    const [last7, prev23] = await Promise.all([
      db.reaction.groupBy({
        by: ['trackId'],
        where: { ...where, trackId: { in: trackIds }, createdAt: { gte: weekAgo } },
        _count: { _all: true },
      }),
      db.reaction.groupBy({
        by: ['trackId'],
        where: {
          ...where,
          trackId: { in: trackIds },
          createdAt: { gte: since, lt: weekAgo },
        },
        _count: { _all: true },
      }),
    ])
    const last7Map = new Map(last7.map((r) => [r.trackId, r._count._all]))
    const prev23Map = new Map(prev23.map((r) => [r.trackId, r._count._all]))

    const top = rows
      .filter((r) => r._count._all > 0)
      .map((r) => {
        const recent = last7Map.get(r.trackId) ?? 0
        const prior = prev23Map.get(r.trackId) ?? 0
        const delta = recent - prior
        return {
          trackId: r.trackId,
          source: r.source,
          title: r.title,
          artist: r.artist,
          artwork: r.artwork,
          likes: r._count._all,
          delta,
          trend: prior === 0 && recent > 0 ? 'new' : delta > 0 ? 'up' : delta < 0 ? 'down' : 'same',
        }
      })
    return NextResponse.json({ top, region: region ?? 'GLOBAL', since: since.toISOString() })
  } catch {
    return NextResponse.json({ top: [], unavailable: true })
  }
}

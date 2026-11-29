import { NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/lib/api'
import { db } from '@/lib/db'
import { ensureNewTables } from '@/lib/db-bootstrap'
import { decodePlaylistCode } from '@/lib/playlist-code'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Q3.11 — community Waves. Anyone can turn a DHUN1 share code into a public
 * community wave. Moderation is automated and honest:
 *  - payload must decode + sanitize (4–18 tracks, capped fields)
 *  - obvious flood/spam rejected (duplicate track-set, repeated titles, links)
 *  - the newest 30 approved waves are kept (oldest fall off)
 * Anonymity: only a self-reported device label, no identity, no IP.
 * The `status` field exists for future manual review (default: approved).
 */

const MAX_BODY = 48 * 1024 // DHUN1 codes for 18 tracks are a few KB
const MAX_KEPT = 30
const SLUG_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

function clean(v: unknown, cap: number): string {
  return typeof v === 'string' ? v.trim().slice(0, cap) : ''
}

function randomSlug(): string {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  let out = ''
  for (const b of bytes) out += SLUG_ALPHABET[b % SLUG_ALPHABET.length]
  return `cw-${out.toLowerCase()}`
}

function setHash(items: { source?: string; trackId: string }[]): string {
  return items
    .map((i) => `${i.source ?? 'yt'}:${i.trackId}`)
    .sort()
    .join('|')
}

/** Obvious spam/flood heuristics — honest, cheap, explainable. */
function looksLikeSpam(title: string, tagline: string, items: { title: string }[]): string | null {
  if (/https?:|www\.|t\.me|bit\.ly/i.test(title) || /https?:|www\./i.test(tagline)) {
    return 'Links are not allowed in wave titles or taglines.'
  }
  const titles = items.map((i) => i.title.trim().toLowerCase()).filter(Boolean)
  if (titles.length >= 4) {
    const unique = new Set(titles)
    if (unique.size / titles.length < 0.5) {
      return 'That looks like a duplicated list — waves need distinct songs.'
    }
  }
  if (/(subscribe|free followers|crypto|airdrop)/i.test(title + ' ' + tagline)) {
    return 'That content is not allowed on Dhun.'
  }
  return null
}

// POST /api/waves/submit { code, title, tagline?, label? } → { ok, slug, count }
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
    const title = clean(body.title, 60)
    const tagline = clean(body.tagline, 90)
    const label = clean(body.label, 24) || 'A listener'
    const code = typeof body.code === 'string' ? body.code.trim() : ''

    if (title.length < 3) {
      return apiError('Give the wave a title (at least 3 characters)', { status: 400 })
    }
    const decoded = decodePlaylistCode(code)
    if (!decoded.ok || !decoded.data) {
      return apiError(decoded.error || 'That share code could not be read', { status: 400 })
    }
    const items = decoded.data.items
    if (items.length < 4 || items.length > 18) {
      return apiError('Waves need 4–18 tracks — trim or extend the playlist first', {
        status: 400,
      })
    }
    const spam = looksLikeSpam(title, tagline, items)
    if (spam) {
      return apiError(spam, { status: 400 })
    }

    // Same track-set submitted twice → return the original honestly.
    const hash = setHash(items)
    const existing = await db.waveSubmission.findMany({ select: { slug: true, items: true } })
    for (const row of existing) {
      const rowItems = JSON.parse(row.items) as { source?: string; trackId: string }[]
      if (setHash(rowItems) === hash) {
        return NextResponse.json({ ok: true, slug: row.slug, count: items.length, existing: true })
      }
    }

    const slug = randomSlug()
    await db.waveSubmission.create({
      data: {
        slug,
        title,
        tagline,
        label,
        status: 'approved',
        items: JSON.stringify(items),
      },
    })

    // Keep the newest 30 approved waves.
    const kept = await db.waveSubmission.findMany({
      where: { status: 'approved' },
      orderBy: { createdAt: 'desc' },
      take: MAX_KEPT,
      select: { id: true },
    })
    const keptIds = kept.map((k) => k.id)
    await db.waveSubmission.deleteMany({ where: { status: 'approved', id: { notIn: keptIds } } })

    return NextResponse.json({ ok: true, slug, count: items.length, existing: false })
  } catch {
    return apiError('Could not submit the wave', { status: 500 })
  }
}

// GET /api/waves/submit → { waves: [{ slug, title, tagline, label, count, plays, createdAt }] }
export async function GET() {
  try {
    if (!(await ensureNewTables())) {
      return NextResponse.json({ waves: [] })
    }
    const rows = await db.waveSubmission.findMany({
      where: { status: 'approved' },
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: { slug: true, title: true, tagline: true, label: true, items: true, plays: true, createdAt: true },
    })
    return NextResponse.json({
      waves: rows.map((r) => ({
        slug: r.slug,
        title: r.title,
        tagline: r.tagline,
        label: r.label,
        count: (JSON.parse(r.items) as unknown[]).length,
        plays: r.plays,
        createdAt: r.createdAt.toISOString(),
      })),
    })
  } catch {
    return NextResponse.json({ waves: [] })
  }
}

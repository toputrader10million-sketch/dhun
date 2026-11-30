import { NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/lib/api'
import { resolveAudiusStreamUrl } from '@/lib/audius'
import { proxyMediaResponse } from '@/lib/streams'
import { decodeInstancesParam } from '@/lib/instance-registry'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET → streaming proxy for Audius tracks (CDN mp3), Range-aware, piped through.
// Q4.14 — ?inst= carries user-registered custom gateways (validated); they are
// tried before auto-discovery.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!id) return apiError('Missing track id', { status: 400 })

  try {
    const preferredHosts = decodeInstancesParam(req.nextUrl.searchParams.get('inst'))
      .filter((i) => i.kind === 'audius')
      .map((i) => i.url)
    const streamUrl = await resolveAudiusStreamUrl(id, preferredHosts)
    const response = await proxyMediaResponse(
      streamUrl,
      req.headers.get('range'),
      'audio/mpeg',
      req.signal
    )
    return response
  } catch (err) {
    return apiError(err instanceof Error ? err.message : 'Audius stream failed', {
      status: 502,
    })
  }
}

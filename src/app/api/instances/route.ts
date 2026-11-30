import { NextRequest, NextResponse } from 'next/server'
import { getPreferredInstance, PIPED_INSTANCES } from '@/lib/piped'
import { probeAllInstances } from '@/lib/instance-health'
import { decodeInstancesParam } from '@/lib/instance-registry'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Q1.4 — probe state + summaries moved to src/lib/instance-health.ts so the
// /api/health beacon reads the same ring buffers. This route stays the
// "live re-test" endpoint the Network dashboard refreshes every 30s.
//
// Q4.14 — ?inst= (base64url JSON, server-validated) adds the user's custom
// gateways to the probe round; each row carries custom: true so the settings
// registry card can render them separately from the built-in fleet.
export async function GET(req: NextRequest) {
  const checkedAt = new Date().toISOString()
  const preferred = getPreferredInstance()
  const custom = decodeInstancesParam(req.nextUrl.searchParams.get('inst'))
  const instances = await probeAllInstances(preferred, custom)
  return NextResponse.json({ checkedAt, preferred, custom, instances: [...instances] })
}

// Q4.14 — the built-in fleet as a constant, for clients that only need the
// registry list without a probe round.
export function HEAD() {
  return new NextResponse(null, {
    status: 200,
    headers: { 'x-dhun-instances': PIPED_INSTANCES.join(',') },
  })
}

'use client'
/* Q4.14 — Custom gateway registry card (Settings → Music network).
 *
 * Add / health-check / pin free Piped & Audius gateways. Storage is local;
 * the list travels per-request as a validated ?inst= param on stream
 * resolution + probe routes. Custom gateways are tried FIRST for Hi-Fi
 * streaming, Audius streaming and client-assisted downloads; content search
 * keeps using the built-in fleet (stated honestly below).
 */
import { useState } from 'react'
import { Check, Loader2, Pin, PinOff, Plus, RadioTower, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { useInstances, customInstancesParam } from '@/store/instances'

interface Row {
  name: string
  url: string
  ok: boolean
  latencyMs: number
  custom?: boolean
  kind?: 'piped' | 'audius'
}

export function InstanceRegistryCard() {
  const t = useT()
  const piped = useInstances((s) => s.customPiped)
  const audius = useInstances((s) => s.customAudius)
  const pin = useInstances((s) => s.pin)
  const addPiped = useInstances((s) => s.addPiped)
  const addAudius = useInstances((s) => s.addAudius)
  const removePiped = useInstances((s) => s.removePiped)
  const removeAudius = useInstances((s) => s.removeAudius)
  const setPin = useInstances((s) => s.setPin)

  const [pipedInput, setPipedInput] = useState('')
  const [audiusInput, setAudiusInput] = useState('')
  const [checking, setChecking] = useState(false)
  const [rows, setRows] = useState<Row[] | null>(null)

  const hasCustom = piped.length > 0 || audius.length > 0

  const healthCheck = async () => {
    if (!hasCustom) return
    setChecking(true)
    try {
      const inst = customInstancesParam()
      const res = await fetch(`/api/instances${inst ? `?inst=${encodeURIComponent(inst)}` : ''}`)
      if (!res.ok) throw new Error(String(res.status))
      const data = (await res.json()) as { instances?: Row[] }
      const customRows = (data.instances ?? []).filter((r) => r.custom)
      setRows(customRows)
    } catch {
      toast.error(t('Health check failed'), { description: t('Check your connection and try again.') })
    } finally {
      setChecking(false)
    }
  }

  const submitPiped = () => {
    const raw = pipedInput.trim()
    if (!raw) return
    const res = addPiped(raw)
    if (!res.ok) {
      toast.error(t('Gateway not added'), { description: res.reason ? t(res.reason) : undefined })
      return
    }
    setPipedInput('')
    setRows(null)
    toast.success(t('Gateway registered'), { description: t('It is tried first for Hi-Fi streaming and downloads.') })
  }

  const submitAudius = () => {
    const raw = audiusInput.trim()
    if (!raw) return
    const res = addAudius(raw)
    if (!res.ok) {
      toast.error(t('Gateway not added'), { description: res.reason ? t(res.reason) : undefined })
      return
    }
    setAudiusInput('')
    setRows(null)
    toast.success(t('Gateway registered'), { description: t('It is tried first for Audius streaming.') })
  }

  const renderList = (items: string[], kind: 'piped' | 'audius', remove: (u: string) => void) => {
    if (items.length === 0) return null
    return (
      <ul className="mt-1.5 space-y-1">
        {items.map((url) => {
          const row = rows?.find((r) => r.url === url)
          const isPinned = pin === url
          return (
            <li
              key={url}
              className="flex items-center justify-between gap-2 rounded-lg bg-background/60 px-2 py-1.5"
            >
              <span className="flex min-w-0 items-center gap-2">
                {row && (
                  <span
                    className={cn('h-2 w-2 shrink-0 rounded-full', row.ok ? 'bg-emerald-500' : 'bg-destructive')}
                    aria-hidden
                  />
                )}
                <span className="truncate text-xs" title={url}>
                  {url.replace(/^https?:\/\//, '')}
                  <span className="ml-1.5 rounded bg-muted px-1 py-px text-[9px] uppercase tracking-wide text-muted-foreground">
                    {kind === 'piped' ? 'Piped' : 'Audius'}
                  </span>
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-0.5">
                {row && row.ok && (
                  <span className="text-[10px] text-muted-foreground tabular-nums">{row.latencyMs} ms</span>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 rounded-full"
                  onClick={() => {
                    setPin(isPinned ? null : url)
                    if (!isPinned) toast.success(t('Pinned — this gateway is tried first'))
                  }}
                  aria-label={isPinned ? t('Unpin gateway') : t('Pin gateway as first choice')}
                >
                  {isPinned ? (
                    <Pin className="h-3.5 w-3.5 text-primary" />
                  ) : (
                    <PinOff className="h-3.5 w-3.5 text-muted-foreground" />
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 rounded-full text-muted-foreground hover:text-destructive"
                  onClick={() => {
                    remove(url)
                    setRows((prev) => (prev ? prev.filter((r) => r.url !== url) : null))
                  }}
                  aria-label={t('Remove gateway')}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </span>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className="space-y-3 rounded-xl border bg-accent/20 p-3" data-testid="instance-registry-card">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <RadioTower className="h-3.5 w-3.5 text-primary" aria-hidden /> {t('Custom gateways')}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            {t(
              'Register your own free Piped/Audius gateways — they are tried first for streaming and downloads. HTTPS public hosts only, stored on this device.'
            )}
          </p>
        </div>
        {hasCustom && (
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 rounded-full gap-1.5"
            onClick={healthCheck}
            disabled={checking}
          >
            {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            {t('Health check')}
          </Button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Input
          value={pipedInput}
          onChange={(e) => setPipedInput(e.target.value)}
          placeholder="pipedapi.example.org"
          aria-label={t('Piped gateway URL')}
          className="h-9 flex-1 rounded-lg bg-background/70 text-xs"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              submitPiped()
            }
          }}
        />
        <Button size="sm" className="h-9 shrink-0 rounded-lg gap-1" onClick={submitPiped} disabled={!pipedInput.trim()}>
          <Plus className="h-3.5 w-3.5" /> Piped
        </Button>
      </div>
      {renderList(piped, 'piped', removePiped)}

      <div className="flex items-center gap-2">
        <Input
          value={audiusInput}
          onChange={(e) => setAudiusInput(e.target.value)}
          placeholder="discoveryprovider.audius.co"
          aria-label={t('Audius gateway URL')}
          className="h-9 flex-1 rounded-lg bg-background/70 text-xs"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              submitAudius()
            }
          }}
        />
        <Button size="sm" variant="outline" className="h-9 shrink-0 rounded-lg gap-1" onClick={submitAudius} disabled={!audiusInput.trim()}>
          <Plus className="h-3.5 w-3.5" /> Audius
        </Button>
      </div>
      {renderList(audius, 'audius', removeAudius)}

      {rows && rows.length > 0 && (
        <p className="text-[11px] text-muted-foreground">
          {rows.every((r) => r.ok)
            ? t('All registered gateways responded.')
            : t('Some gateways are not responding — they are skipped automatically until they recover.')}
        </p>
      )}
      <p className="text-[11px] leading-snug text-muted-foreground">
        {t('Search and browsing always use the built-in community fleet; your gateways only take priority for streams and downloads.')}
      </p>
    </div>
  )
}

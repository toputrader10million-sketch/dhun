'use client'
/* Dhun — Charts (Day 14): region-curated YouTube charts + Audius trending,
 * with genre tabs. Fully responsive: card rows scroll horizontally on mobile,
 * grid sections on desktop. Q3.12: the Loved tab gains region filtering and
 * weekly trend badges ("up 3" / "new" — anonymous aggregate deltas). */
import { useCallback, useEffect, useState } from 'react'
import { BarChart3, AudioWaveform, RefreshCw, Globe, Heart, Flame, TrendingUp, Sparkles, Minus, TrendingDown } from 'lucide-react'
import { TrackCardRow } from '@/components/track-card'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/empty-state'
import type { MusicItem } from '@/lib/types'
import { usePlayer } from '@/store/player'
import { reportDegraded } from '@/store/degraded'
import { useT } from '@/lib/i18n'
import { useSettings } from '@/store/settings'
import { cn } from '@/lib/utils'

interface ChartSection {
  title: string
  items: MusicItem[]
  source: 'yt' | 'au'
}

type Mode = 'tops' | 'genre' | 'audius' | 'loved'

interface LovedTrack {
  trackId: string
  source: string
  title: string
  artist: string
  artwork: string | null
  likes: number
  /** Q3.12 — last 7 days vs the prior 23 (anonymous aggregates). */
  delta: number
  trend: 'up' | 'down' | 'same' | 'new'
}

const GENRES = [
  { id: 'pop', label: 'Pop' },
  { id: 'hiphop', label: 'Hip-Hop' },
  { id: 'electronic', label: 'Electronic' },
  { id: 'lofi', label: 'Lo-Fi' },
  { id: 'bollywood', label: 'Bollywood' },
  { id: 'bangla', label: 'Bangla' },
  { id: 'punjabi', label: 'Punjabi' },
  { id: 'rock', label: 'Rock' },
  { id: 'rnb', label: 'R&B' },
  { id: 'classical', label: 'Classical' },
]

const REGION_LABELS: Record<string, string> = {
  BD: 'Bangladesh',
  IN: 'India',
  PK: 'Pakistan',
  US: 'United States',
  GB: 'United Kingdom',
  DE: 'Germany',
  JP: 'Japan',
  GLOBAL: 'Global',
}

export function ChartsView() {
  const t = useT()
  const settingsRegion = useSettings((s) => s.region)
  // Local chart-region override; null = follow the Settings region.
  const [regionSel, setRegionSel] = useState<string | null>(null)
  const region = regionSel ?? settingsRegion
  const [mode, setMode] = useState<Mode>('tops')
  const [genre, setGenre] = useState('pop')
  const [sections, setSections] = useState<ChartSection[]>([])
  const [loved, setLoved] = useState<LovedTrack[] | null>(null)
  const [lovedUnavailable, setLovedUnavailable] = useState(false)
  // Q3.12 — Loved chart region: null = global (all regions).
  const [lovedRegion, setLovedRegion] = useState<string>('GLOBAL')
  const [loading, setLoading] = useState(true)
  const playItem = usePlayer((s) => s.playItem)
  const [refreshKey, setRefreshKey] = useState(0)

  // Fetch on region/mode/genre change. All state updates happen inside async
  // callbacks (never synchronously in the effect body).
  useEffect(() => {
    let alive = true
    if (mode === 'loved') {
      // Day 37 + Q3.12 — community loves with region filter + weekly deltas
      void Promise.resolve().then(() => {
        if (!alive) return
        setLoading(true)
        const qp = lovedRegion && lovedRegion !== 'GLOBAL' ? `?region=${encodeURIComponent(lovedRegion)}` : ''
        fetch(`/api/reactions${qp}`)
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
          .then((d) => {
            if (!alive) return
            setLoved(d.top ?? [])
            setLovedUnavailable(!!d.unavailable)
          })
          .catch(() => {
            if (alive) {
              setLoved([])
              setLovedUnavailable(true)
            }
          })
          .finally(() => {
            if (alive) setLoading(false)
          })
      })
      return () => {
        alive = false
      }
    }
    const params = new URLSearchParams({ region: region || 'GLOBAL' })
    if (mode === 'genre' || mode === 'audius') params.set('genre', genre)
    params.set('mode', mode)
    void Promise.resolve().then(() => {
      if (!alive) return
      setLoading(true)
      setLoved(null)
      return fetch(`/api/charts?${params.toString()}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d) => {
          reportDegraded(d)
          if (alive) setSections(d.sections ?? [])
        })
        .catch(() => {
          if (alive) setSections([])
        })
        .finally(() => {
          if (alive) setLoading(false)
        })
    })
    return () => {
      alive = false
    }
  }, [region, mode, genre, refreshKey, lovedRegion])

  return (
    <div className="px-4 sm:px-6 py-4">
      {/* header */}
      <div className="relative mb-5">
        <div aria-hidden className="dhun-header-aura pointer-events-none absolute -inset-x-4 -top-10 -bottom-4" />
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted-foreground mb-1">{t('Dhun Charts')}</p>
            <h1 className="dhun-gradient-text text-2xl sm:text-3xl font-extrabold tracking-tight">
              {t('What the world is playing')}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {t('Region charts + indie trending, refreshed hourly.')}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setRefreshKey((k) => k + 1)}
            aria-label={t('Refresh charts')}
            className="shrink-0 transition-[background-color,transform] duration-150 active:scale-90"
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {/* mode tabs */}
      <div className="mb-3 flex gap-2 overflow-x-auto dhun-scroll pb-1">
        <button
          onClick={() => setMode('tops')}
          className={cn(
            'flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-[background-color,transform] duration-150 active:scale-95',
            mode === 'tops' ? 'bg-primary text-primary-foreground' : 'bg-accent hover:bg-accent/70'
          )}
          aria-pressed={mode === 'tops'}
        >
          <BarChart3 className="h-3.5 w-3.5" /> {t('Top charts')}
        </button>
        <button
          onClick={() => setMode('audius')}
          className={cn(
            'flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-[background-color,transform] duration-150 active:scale-95',
            mode === 'audius' ? 'bg-primary text-primary-foreground' : 'bg-accent hover:bg-accent/70'
          )}
          aria-pressed={mode === 'audius'}
        >
          <AudioWaveform className="h-3.5 w-3.5" /> {t('Audius')}
        </button>
        <button
          onClick={() => setMode('genre')}
          className={cn(
            'shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-[background-color,transform] duration-150 active:scale-95',
            mode === 'genre' ? 'bg-primary text-primary-foreground' : 'bg-accent hover:bg-accent/70'
          )}
          aria-pressed={mode === 'genre'}
        >
          {t('Genres')}
        </button>
        <button
          onClick={() => setMode('loved')}
          className={cn(
            'flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-[background-color,transform] duration-150 active:scale-95',
            mode === 'loved' ? 'bg-primary text-primary-foreground' : 'bg-accent hover:bg-accent/70'
          )}
          aria-pressed={mode === 'loved'}
        >
          <Heart className="h-3.5 w-3.5" /> {t('Loved')}
        </button>
      </div>

      {/* region pills (top charts + genre×region charts, Day 35) */}
      {(mode === 'tops' || mode === 'genre') && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {['GLOBAL', 'BD', 'IN', 'PK', 'US', 'GB', 'DE', 'JP'].map((r) => (
            <button
              key={r}
              onClick={() => setRegionSel(r)}
              className={cn(
                'flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors',
                region === r
                  ? 'bg-primary/20 text-primary ring-1 ring-primary/40'
                  : 'bg-accent/60 text-muted-foreground hover:text-foreground'
              )}
            >
              <Globe className="h-3 w-3" /> {REGION_LABELS[r] ?? r}
            </button>
          ))}
          <span className="hidden items-center text-[11px] text-muted-foreground sm:flex">
            {mode === 'genre'
              ? t('Pick a region to flavor the genre chart.')
              : t('Charts only — your home feed region is in Settings.')}
          </span>
        </div>
      )}

      {/* genre chips (genre mode) */}
      {mode === 'genre' && (
        <div className="mb-4 flex gap-2 overflow-x-auto dhun-scroll pb-1">
          {GENRES.map((g) => (
            <button
              key={g.id}
              onClick={() => setGenre(g.id)}
              className={cn(
                'shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-[background-color,transform] duration-150 active:scale-95',
                genre === g.id ? 'bg-primary text-primary-foreground' : 'bg-accent hover:bg-accent/70'
              )}
              aria-pressed={genre === g.id}
            >
              {g.label}
            </button>
          ))}
        </div>
      )}

      {/* audius genre chips reuse GENRES when in audius mode */}
      {mode === 'audius' && (
        <div className="mb-4 flex gap-2 overflow-x-auto dhun-scroll pb-1">
          {GENRES.filter((g) => ['pop', 'hiphop', 'electronic', 'lofi', 'rock', 'rnb', 'classical'].includes(g.id)).map(
            (g) => (
              <button
                key={g.id}
                onClick={() => setGenre(g.id)}
                className={cn(
                  'shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-[background-color,transform] duration-150 active:scale-95',
                  genre === g.id ? 'bg-primary text-primary-foreground' : 'bg-accent hover:bg-accent/70'
                )}
                aria-pressed={genre === g.id}
              >
                {g.label}
              </button>
            )
          )}
        </div>
      )}

      {/* Loved region pills (Q3.12 — community loves per region) */}
      {mode === 'loved' && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {['GLOBAL', 'BD', 'IN', 'PK', 'US', 'GB', 'DE', 'JP'].map((r) => (
            <button
              key={r}
              onClick={() => setLovedRegion(r)}
              className={cn(
                'flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors',
                lovedRegion === r
                  ? 'bg-primary/20 text-primary ring-1 ring-primary/40'
                  : 'bg-accent/60 text-muted-foreground hover:text-foreground'
              )}
            >
              <Globe className="h-3 w-3" /> {REGION_LABELS[r] ?? r}
            </button>
          ))}
          <span className="hidden items-center text-[11px] text-muted-foreground sm:flex">
            {t('Loves follow the listener\u2019s Settings region — switch above.')}
          </span>
        </div>
      )}

      {/* loading skeletons */}
      {loading && (
        <div className="space-y-6">
          <Skeleton className="h-5 w-44" />
          <div className="flex gap-4 overflow-hidden">
            {[...Array(6)].map((_, i) => (
              <Skeleton key={i} className="h-44 w-36 sm:w-40 shrink-0 rounded-xl" />
            ))}
          </div>
        </div>
      )}

      {!loading && mode === 'loved' && loved && loved.length === 0 && (
        <EmptyState
          icon={Flame}
          title={t('No community loves yet')}
          hint={
            lovedUnavailable
              ? t('The reaction service is warming up — check back later.')
              : t('Be the first: tap the ♥ on any song you love. Counts are anonymous and aggregated — no accounts, no tracking.')
          }
        />
      )}

      {!loading && mode === 'loved' && loved && loved.length > 0 && (
        <>
          <TrackCardRow
            title={t('Loved by the community — last 30 days')}
            items={loved.map((lv) => ({
              id: lv.trackId,
              title: lv.title,
              artist: lv.artist,
              artwork: lv.artwork || '',
              duration: 0,
              source: lv.source as 'yt' | 'au',
            }))}
            badge={(item) => {
              const lv = loved.find((x) => x.trackId === item.id)
              if (!lv) return null
              if (lv.trend === 'new') {
                return (
                  <span className="inline-flex items-center gap-0.5 text-primary" aria-label={t('New this week')}>
                    <Sparkles className="h-2.5 w-2.5" aria-hidden="true" /> {t('new')}
                  </span>
                )
              }
              if (lv.trend === 'up') {
                return (
                  <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400" aria-label={t('Up {0} this week', [lv.delta])}>
                    <TrendingUp className="h-2.5 w-2.5" aria-hidden="true" /> +{lv.delta}
                  </span>
                )
              }
              if (lv.trend === 'down') {
                return (
                  <span className="inline-flex items-center gap-0.5 text-muted-foreground" aria-label={t('Down {0} this week', [Math.abs(lv.delta)])}>
                    <TrendingDown className="h-2.5 w-2.5" aria-hidden="true" /> {lv.delta}
                  </span>
                )
              }
              return (
                <span className="inline-flex items-center gap-0.5 text-muted-foreground" aria-label={t('Steady this week')}>
                  <Minus className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
              )
            }}
            onPlayAll={() => {
              const items = loved.map((lv) => ({
                id: lv.trackId,
                title: lv.title,
                artist: lv.artist,
                artwork: lv.artwork || '',
                duration: 0,
                source: lv.source as 'yt' | 'au',
              }))
              if (items.length > 0) playItem(items[0], items)
            }}
          />
          <p className="mt-2 text-[11px] text-muted-foreground">
            {t('Built from anonymous ♥ reactions — aggregated counts only, never personal data. Badges show this week\u2019s anonymous momentum (last 7 days vs the 23 before). Songs age out after 30 days.')}
          </p>
        </>
      )}

      {!loading && mode !== 'loved' && sections.length === 0 && (
        <EmptyState
          icon={BarChart3}
          title={t('Charts are warming up')}
          hint={t("The chart network didn't respond — tap refresh in a moment.")}
        />
      )}

      {!loading && mode !== 'loved' &&
        sections.map((section, si) => (
          <div
            key={section.title}
            className="dhun-fade-up"
            style={{ animationDelay: `${Math.min(si * 90, 450)}ms` }}
          >
            <TrackCardRow
              title={section.title}
              items={section.items}
              onPlayAll={
                section.items.length > 0 ? () => playItem(section.items[0], section.items) : undefined
              }
            />
          </div>
        ))}

      {!loading && mode !== 'loved' && sections.some((s) => s.source === 'au') && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Audius sections stream directly — no YouTube required, works offline-friendly.
        </p>
      )}
    </div>
  )
}

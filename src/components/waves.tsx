'use client'

/**
 * Day 36 — Waves editorial strip for Home. Four curated gradient cards
 * (Bangla / Bollywood / Punjab / Global). Tapping a card resolves its track
 * list via /api/waves?id=… and expands a row below the strip. Results are
 * cached per session; reduced-motion aware.
 * Q3.11 — community-submitted waves (DB-backed, share-code pipeline) appear
 * after the editorial cards, honestly labeled "Community".
 */

import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Drum, Film, Globe2, Loader2, Waves, X, Users } from 'lucide-react'
import { TrackCardRow } from '@/components/track-card'
import { Skeleton } from '@/components/ui/skeleton'
import { WAVES, type WaveMeta, type WaveTrackResponse } from '@/lib/waves'
import { useT } from '@/lib/i18n'
import { reportDegraded } from '@/store/degraded'
import type { MusicItem } from '@/lib/types'
import { usePlayer } from '@/store/player'
import { cn } from '@/lib/utils'

const WAVE_ICONS: Record<WaveMeta['icon'], typeof Waves> = {
  waves: Waves,
  film: Film,
  drum: Drum,
  globe: Globe2,
}

interface CommunityWaveMeta {
  slug: string
  title: string
  tagline: string
  label: string
  count: number
  plays: number
}

export function WavesStrip() {
  const t = useT()
  const [openId, setOpenId] = useState<string | null>(null)
  const [tracks, setTracks] = useState<Record<string, MusicItem[]>>({})
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [failedId, setFailedId] = useState<string | null>(null)
  const [community, setCommunity] = useState<CommunityWaveMeta[] | null>(null)
  const playItem = usePlayer((s) => s.playItem)
  const reduceMotion = !!useReducedMotion()

  // Q3.11 — community waves load alongside (failure is silent: editorial
  // waves must never depend on community storage).
  useEffect(() => {
    let alive = true
    fetch('/api/waves/submit')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        if (alive) setCommunity(d.waves ?? [])
      })
      .catch(() => {
        if (alive) setCommunity([])
      })
    return () => {
      alive = false
    }
  }, [])

  const toggle = async (id: string) => {
    if (openId === id) {
      setOpenId(null)
      return
    }
    setOpenId(id)
    if (tracks[id] || loadingId) return
    setLoadingId(id)
    setFailedId(null)
    try {
      const res = await fetch(`/api/waves?id=${encodeURIComponent(id)}`)
      if (!res.ok) throw new Error(String(res.status))
      const d = (await res.json()) as { wave: WaveTrackResponse }
      reportDegraded(d)
      setTracks((prev) => ({ ...prev, [id]: d.wave.items }))
      if (d.wave.items.length === 0) setFailedId(id)
    } catch {
      setFailedId(id)
    } finally {
      setLoadingId(null)
    }
  }

  const editorialOpen = WAVES.find((w) => w.id === openId)
  const communityOpen = community?.find((w) => w.slug === openId)
  const openItems = openId ? tracks[openId] : undefined
  // Title shown above the expanded row (editorial vs community).
  const openTitle = editorialOpen
    ? `${editorialOpen.title} — ${openItems?.length ?? 0} picks`
    : communityOpen
      ? `${communityOpen.title} — ${openItems?.length ?? 0} ${t('picks')} · ${communityOpen.label}`
      : ''

  return (
    <section className="mb-8" aria-label={t('Waves — curated editorial picks')}>
      <div className="mb-3 flex items-center gap-2">
        <Waves className="h-4 w-4 text-primary" aria-hidden="true" />
        <h2 className="text-lg font-bold">{t('Waves')}</h2>
        <span className="rounded-full bg-primary/15 text-primary text-[10px] font-semibold px-2 py-0.5">
          {t('curated by Dhun')}
        </span>
      </div>

      <div className="flex gap-3 overflow-x-auto dhun-scroll pb-2 snap-x" role="group" aria-label={t('Waves')}>
        {WAVES.map((wave, i) => {
          const Icon = WAVE_ICONS[wave.icon]
          const open = openId === wave.id
          return (
            <button
              key={wave.id}
              onClick={() => void toggle(wave.id)}
              aria-pressed={open}
              aria-label={`${wave.title} — ${wave.tagline}`}
              className={cn(
                'group relative flex shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br p-4 text-left transition-[transform,box-shadow] duration-200 active:scale-[0.97]',
                'h-36 w-52 sm:w-60',
                wave.gradient,
                open
                  ? 'ring-2 ring-foreground/70 shadow-lg shadow-black/30'
                  : 'ring-1 ring-white/10 hover:shadow-md hover:shadow-black/20'
              )}
              style={{
                animation: reduceMotion ? undefined : `dhun-fade-up 400ms ease-out both`,
                animationDelay: `${i * 70}ms`,
              }}
            >
              {/* subtle texture ring */}
              <span
                aria-hidden
                className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-white/10 blur-xl transition-transform duration-300 group-hover:scale-125"
              />
              <Icon className="relative h-5 w-5 text-white/90" aria-hidden="true" />
              <span className="relative">
                <span className="block text-base font-extrabold leading-tight text-white drop-shadow-sm">
                  {wave.title}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-white/85">
                  {wave.tagline}
                </span>
              </span>
            </button>
          )
        })}

        {/* Q3.11 — community waves (auto-moderated, share-code submissions) */}
        {community && community.length > 0 && (
          <>
            <div className="flex shrink-0 snap-start flex-col justify-center" aria-hidden="true">
              <span className="flex items-center gap-1.5 rounded-full bg-accent/60 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground">
                <Users className="h-3 w-3" /> {t('from listeners')}
              </span>
            </div>
            {community.map((wave) => {
              const open = openId === wave.slug
              return (
                <button
                  key={wave.slug}
                  onClick={() => void toggle(wave.slug)}
                  aria-pressed={open}
                  aria-label={`${wave.title} — community wave by ${wave.label}`}
                  className={cn(
                    'group relative flex shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-teal-700 via-teal-600 to-emerald-400 p-4 text-left transition-[transform,box-shadow] duration-200 active:scale-[0.97]',
                    'h-36 w-52 sm:w-60',
                    open
                      ? 'ring-2 ring-foreground/70 shadow-lg shadow-black/30'
                      : 'ring-1 ring-white/10 hover:shadow-md hover:shadow-black/20'
                  )}
                >
                  <span
                    aria-hidden
                    className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-white/10 blur-xl transition-transform duration-300 group-hover:scale-125"
                  />
                  <span className="relative flex items-center gap-1.5">
                    <Waves className="h-4 w-4 text-white/90" aria-hidden="true" />
                    <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                      {t('community')}
                    </span>
                  </span>
                  <span className="relative">
                    <span className="block text-base font-extrabold leading-tight text-white drop-shadow-sm">
                      {wave.title}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-white/85">
                      {t('{0} picks · by {1}', [wave.count, wave.label])}
                    </span>
                  </span>
                </button>
              )
            })}
          </>
        )}
        {community === null && (
          <div className="flex shrink-0 flex-col justify-center gap-2" aria-hidden="true">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-20" />
          </div>
        )}
      </div>

      {/* expanded wave row */}
      <AnimatePresence initial={false}>
        {(editorialOpen || communityOpen) && (
          <motion.div
            key={openId}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="relative pt-2">
              <button
                onClick={() => setOpenId(null)}
                aria-label={t('Close the wave')}
                className="absolute right-0 top-3 z-10 rounded-full bg-accent/80 p-1.5 text-muted-foreground transition-colors hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              {loadingId === openId ? (
                <div className="flex gap-4 overflow-hidden py-2">
                  {[...Array(5)].map((_, i) => (
                    <Skeleton key={i} className="h-44 w-36 sm:w-40 shrink-0 rounded-xl" />
                  ))}
                </div>
              ) : failedId === openId || (openItems && openItems.length === 0) ? (
                <p className="py-3 text-xs text-muted-foreground">
                  {t('This wave couldn\u2019t load right now — tap the card again in a moment.')}
                </p>
              ) : openItems && openItems.length > 0 ? (
                <TrackCardRow
                  title={openTitle}
                  items={openItems}
                  onPlayAll={() => playItem(openItems[0], openItems)}
                />
              ) : null}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* invisible spinner only for a11y while switching waves */}
      {loadingId && <Loader2 className="sr-only" aria-live="polite" />}
    </section>
  )
}

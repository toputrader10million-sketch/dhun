'use client'

/**
 * Day 40 → Q4.17 — Onboarding tour v2 for first-time visitors.
 *
 * Five skippable steps, each with a LIVE demo (not screenshots):
 *   1. welcome        — real weather chip for the user's region
 *   2. discover       — a working voice-search try-it button
 *   3. personalize    — theme swatches that actually restyle the app + free Pro unlock
 *   4. together       — opens the real Listen-together dialog
 *   5. keep           — offline favorites, shortcuts, one-click full export
 *
 * Shown only when there is no sign of an existing user: the `dhun-onboarded`
 * flag is unset AND no persisted settings/player state exists (so returning
 * users are never nagged). Finishing or skipping sets the flag permanently.
 */

import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AudioWaveform,
  Check,
  Compass,
  Crown,
  Download,
  Heart,
  Keyboard,
  ListMusic,
  Loader2,
  Mic2,
  Mic,
  Settings,
  Sparkles,
  Users,
  WifiOff,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/i18n'
import { useSettings } from '@/store/settings'
import { useUi } from '@/store/ui'
import { useProSheet } from '@/components/premium/pro-sheet'
import { useVoiceSearch, VOICE_LOCALE_BY_REGION } from '@/hooks/use-voice-search'
import { cn } from '@/lib/utils'

const FLAG = 'dhun-onboarded'

/* Region → representative city (mirrors home-view, kept in sync). */
const REGION_COORDS: Record<string, { lat: number; lon: number; city: string }> = {
  BD: { lat: 23.81, lon: 90.41, city: 'Dhaka' },
  IN: { lat: 28.61, lon: 77.21, city: 'Delhi' },
  US: { lat: 40.71, lon: -74.01, city: 'New York' },
  GB: { lat: 51.51, lon: -0.13, city: 'London' },
  DE: { lat: 52.52, lon: 13.4, city: 'Berlin' },
  JP: { lat: 35.68, lon: 139.69, city: 'Tokyo' },
}

const THEME_SWATCHES: { id: string; label: string; ring: string }[] = [
  { id: 'midnight-rose', label: 'Midnight Rose', ring: 'ring-rose-400' },
  { id: 'aurora', label: 'Aurora', ring: 'ring-emerald-400' },
  { id: 'sunset', label: 'Sunset', ring: 'ring-orange-400' },
]

const STEPS: {
  key: string
  icon: typeof AudioWaveform
  title: string
  body: string
  points: { icon: typeof Heart; text: string }[]
  demo?: 'weather' | 'voice' | 'themes' | 'rooms'
}[] = [
  {
    key: 'welcome',
    icon: AudioWaveform,
    title: 'Welcome to Dhun',
    body: 'A free music platform — everything below works without an account, without ads, forever.',
    points: [
      { icon: Heart, text: 'Search YouTube, Audius & Creative Commons catalogs' },
      { icon: WifiOff, text: 'Offline downloads that survive dead zones' },
      { icon: Mic2, text: 'Lyrics with karaoke mode — synced line by line' },
    ],
    demo: 'weather',
  },
  {
    key: 'discover',
    icon: Compass,
    title: 'Find music your way',
    body: 'Speak it, type it, or ask — Explore understands all three.',
    points: [
      { icon: Mic, text: 'Voice search in your region\'s language — try it right here' },
      { icon: Sparkles, text: '"Ask Dhun AI" understands plain sentences ("rainy evening bangla songs")' },
      { icon: AudioWaveform, text: 'Copilot dock: playable picks + it can act — themes, queue, sleep timer' },
    ],
    demo: 'voice',
  },
  {
    key: 'personalize',
    icon: Crown,
    title: 'Make it yours',
    body: 'Themes, accents and Dhun Pro — a free comfort layer, no payment exists.',
    points: [
      { icon: Sparkles, text: 'Tap a swatch — the app restyles instantly, for real' },
      { icon: Crown, text: 'Pro adds Imperial Gold, AI DJ, per-source EQ, visualizers — unlock free' },
      { icon: ListMusic, text: 'Sleep timer, smart radio and auto-mix keep nights and workouts smooth' },
    ],
    demo: 'themes',
  },
  {
    key: 'together',
    icon: Users,
    title: 'Listen together',
    body: 'Anonymous, account-free shared rooms — you stay a device label, nothing more.',
    points: [
      { icon: Users, text: 'Create a room, share the code, everyone hears the same queue' },
      { icon: Heart, text: 'Send emoji pulses that float on everyone\'s player' },
      { icon: Sparkles, text: 'Community Waves: listener-built mixes you can publish from Library' },
    ],
    demo: 'rooms',
  },
  {
    key: 'keep',
    icon: Download,
    title: 'Keep what you love',
    body: 'Local-first, cloud-synced, and exportable — leaving with everything is a feature, not a trick.',
    points: [
      { icon: Heart, text: '♥ any song — favorites can auto-download for offline' },
      { icon: Keyboard, text: 'Space to play, ←/→ to seek, ? for all shortcuts' },
      { icon: Download, text: 'Settings → Cloud Sync → "Export everything": one-click full backup' },
    ],
  },
]

function isReturningUser(): boolean {
  try {
    // Any persisted store = the user has used Dhun before the tour existed
    return !!localStorage.getItem('dhun-settings') || !!localStorage.getItem('dhun-player')
  } catch {
    return false
  }
}

/* ---------- live demos ---------- */

function WeatherDemo() {
  const t = useT()
  const region = useSettings((s) => s.region)
  const [weather, setWeather] = useState<{ temp: number; label: string; glyph: string } | null>(null)
  const [failed, setFailed] = useState(false)
  const aliveRef = useRef(true)
  useEffect(() => {
    aliveRef.current = true
    const coords = REGION_COORDS[region] ?? REGION_COORDS.BD
    fetch(`/api/weather?lat=${coords.lat}&lon=${coords.lon}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((d: { temp?: number; label?: string; glyph?: string }) => {
        if (aliveRef.current && typeof d.temp === 'number') {
          setWeather({ temp: d.temp, label: d.label ?? '', glyph: d.glyph ?? '' })
        } else if (aliveRef.current) {
          setFailed(true)
        }
      })
      .catch(() => {
        if (aliveRef.current) setFailed(true)
      })
    return () => {
      aliveRef.current = false
    }
  }, [region])
  const city = (REGION_COORDS[region] ?? REGION_COORDS.BD).city
  return (
    <div className="mt-4 flex items-center gap-2.5 rounded-xl border bg-accent/30 px-3 py-2.5" data-testid="tour-weather-demo">
      {weather ? (
        <>
          <span className="text-2xl leading-none" aria-hidden>{weather.glyph}</span>
          <div>
            <p className="text-sm font-bold leading-tight tabular-nums">
              {Math.round(weather.temp)}°C · {city}
            </p>
            <p className="text-[11px] text-muted-foreground leading-tight">{weather.label} — {t('the home feed adapts to it')}</p>
          </div>
        </>
      ) : failed ? (
        <p className="text-xs text-muted-foreground">{t('Weather is offline right now — the feed adapts when it returns.')}</p>
      ) : (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> {t('Checking your sky…')}
        </p>
      )}
    </div>
  )
}

function VoiceDemo() {
  const t = useT()
  const region = useSettings((s) => s.region)
  const [heard, setHeard] = useState('')
  const voice = useVoiceSearch({
    locale: VOICE_LOCALE_BY_REGION[region] ?? 'en-US',
    onFinal: (text) => setHeard(text),
  })
  return (
    <div className="mt-4 rounded-xl border bg-accent/30 px-3 py-2.5" data-testid="tour-voice-demo">
      <div className="flex items-center gap-2.5">
        <Button
          size="sm"
          variant={voice.listening ? 'secondary' : 'default'}
          className="h-8 shrink-0 rounded-full gap-1.5"
          onClick={() => {
            if (voice.listening) {
              voice.stop()
            } else {
              setHeard('')
              voice.clearError()
              voice.start()
            }
          }}
          disabled={!voice.supported}
        >
          {voice.listening ? (
            <>
              <span className="relative flex h-2 w-2" aria-hidden>
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
              </span>
              {t('Stop')}
            </>
          ) : (
            <>
              <Mic className="h-3.5 w-3.5" aria-hidden /> {t('Try voice search')}
            </>
          )}
        </Button>
        <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground" aria-live="polite">
          {voice.error
            ? t('Microphone blocked — allow mic access in your browser settings.')
            : voice.interim || heard || (voice.supported ? t('Say an artist, a mood, a language…') : t('Voice recognition is unavailable right now.'))}
        </p>
      </div>
    </div>
  )
}

function ThemesDemo() {
  const t = useT()
  const appTheme = useSettings((s) => s.appTheme)
  const setAppTheme = useSettings((s) => s.setAppTheme)
  const openSheet = useProSheet((s) => s.openSheet)
  return (
    <div className="mt-4 space-y-2" data-testid="tour-themes-demo">
      <div className="flex items-center gap-2">
        {THEME_SWATCHES.map((sw) => (
          <button
            key={sw.id}
            onClick={() => setAppTheme(sw.id)}
            className={cn(
              'group relative flex-1 rounded-lg border px-2 py-2 text-center transition-transform active:scale-95',
              appTheme === sw.id && 'ring-2 ' + sw.ring
            )}
            aria-pressed={appTheme === sw.id}
          >
            <span className="flex items-center justify-center gap-1 text-[11px] font-semibold">
              {appTheme === sw.id && <Check className="h-3 w-3 text-primary" aria-hidden />}
              {sw.label}
            </span>
          </button>
        ))}
      </div>
      <Button
        size="sm"
        variant="outline"
        className="h-8 w-full rounded-full gap-1.5"
        onClick={() => openSheet()}
        data-testid="tour-pro-open"
      >
        <Crown className="h-3.5 w-3.5" aria-hidden /> {t('Unlock Dhun Pro — free')}
      </Button>
    </div>
  )
}

export function OnboardingTour() {
  const t = useT()
  const setView = useUi((s) => s.setView)
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(0)
  const reduceMotion = !!useReducedMotion()

  useEffect(() => {
    try {
      if (localStorage.getItem(FLAG)) return
      if (isReturningUser()) {
        // Existing users silently get the flag — no tour, ever.
        localStorage.setItem(FLAG, 'done')
        return
      }
      const t = setTimeout(() => setOpen(true), 1400)
      return () => clearTimeout(t)
    } catch {
      /* storage blocked — stay silent */
    }
  }, [])

  const finish = () => {
    setOpen(false)
    try {
      localStorage.setItem(FLAG, 'done')
    } catch {}
  }

  const openRoomsDemo = () => {
    finish()
    // Let the tour unmount, then stage the real dialog.
    setTimeout(() => useUi.getState().openListen(), 80)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish()
      if (e.key === 'Enter') {
        if (step < STEPS.length - 1) setStep((s) => s + 1)
        else finish()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, step])

  if (!open) return null
  const s = STEPS[step]
  const Icon = s.icon

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 backdrop-blur-sm p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('Welcome to Dhun — step {0} of {1}', [step + 1, STEPS.length])}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={s.key}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -16, scale: 0.98 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-2xl shadow-black/40"
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">
                  {t('Step {0} of {1}', [step + 1, STEPS.length])}
                </p>
                <h2 className="text-lg font-extrabold tracking-tight">{t(s.title)}</h2>
              </div>
            </div>
            <button
              onClick={finish}
              className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              aria-label={t('Skip the tour')}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <p className="text-sm text-muted-foreground">{t(s.body)}</p>

          <ul className="mt-4 space-y-2.5">
            {s.points.map((p) => {
              const PIcon = p.icon
              return (
                <li key={p.text} className="flex items-start gap-2.5 text-sm">
                  <PIcon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{t(p.text)}</span>
                </li>
              )
            })}
          </ul>

          {/* Q4.17 — live demos */}
          {s.demo === 'weather' && <WeatherDemo />}
          {s.demo === 'voice' && <VoiceDemo />}
          {s.demo === 'themes' && <ThemesDemo />}
          {s.demo === 'rooms' && (
            <Button
              size="sm"
              variant="outline"
              className="mt-4 h-8 w-full rounded-full gap-1.5"
              onClick={openRoomsDemo}
              data-testid="tour-rooms-open"
            >
              <Users className="h-3.5 w-3.5" aria-hidden /> {t('Open the listen-together dialog')}
            </Button>
          )}

          <div className="mt-6 flex items-center justify-between gap-3">
            {/* progress dots */}
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {STEPS.map((_, i) => (
                <span
                  key={i}
                  className={cn(
                    'h-1.5 rounded-full transition-all duration-300',
                    i === step ? 'w-5 bg-primary' : 'w-1.5 bg-muted-foreground/40'
                  )}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              {step === STEPS.length - 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-full gap-1"
                  onClick={() => {
                    setView('settings')
                    finish()
                  }}
                >
                  <Settings className="h-3.5 w-3.5" aria-hidden /> {t('Open Settings')}
                </Button>
              )}
              {step > 0 && (
                <Button variant="ghost" size="sm" className="rounded-full" onClick={() => setStep((v) => v - 1)}>
                  {t('Back')}
                </Button>
              )}
              <Button size="sm" className="rounded-full gap-1" onClick={() => (step < STEPS.length - 1 ? setStep((v) => v + 1) : finish())}>
                {step < STEPS.length - 1 ? t('Next') : t('Start listening')}
              </Button>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

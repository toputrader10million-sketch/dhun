'use client'

/**
 * Q3.10 — persistent room bar. Shows while you are in a listening room:
 * name, listener count, emoji pulses (floaters for the last ~4.5 s), and
 * Leave. Sits at the top like the degraded banner so it is visible in every
 * view. Pulse floaters honor prefers-reduced-motion.
 */

import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Radio, Users, X } from 'lucide-react'
import { useRoom } from '@/store/room'
import { useUi } from '@/store/ui'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const PULSES = ['❤️', '🔥', '👏', '😍', '😂', '😮'] as const
const FLOAT_MS = 4500

export function RoomBar() {
  const t = useT()
  const reduceMotion = !!useReducedMotion()
  const code = useRoom((s) => s.code)
  const name = useRoom((s) => s.name)
  const role = useRoom((s) => s.role)
  const listeners = useRoom((s) => s.listeners)
  const pulses = useRoom((s) => s.pulses)
  const sendPulse = useRoom((s) => s.sendPulse)
  const leaveRoom = useRoom((s) => s.leaveRoom)
  const openListen = useUi((s) => s.openListen)
  const [, force] = useState(0)

  // Re-render every second so old floaters fade out of the list.
  useEffect(() => {
    if (!code) return
    const iv = setInterval(() => force((n) => n + 1), 1000)
    return () => clearInterval(iv)
  }, [code])

  const floats = useMemo(() => {
    const now = Date.now()
    return pulses.filter((p) => now - p.at < FLOAT_MS).slice(-6)
  }, [pulses])

  if (!code) return null

  return (
    <div
      className="sticky top-0 z-40 w-full border-b border-primary/20 bg-primary/10 px-3 py-1.5 backdrop-blur-sm"
      role="status"
      aria-label={t('Listening room')}
    >
      <div className="mx-auto flex max-w-3xl items-center gap-2">
        <button
          onClick={openListen}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          aria-label={t('Open room details')}
        >
          <Radio className="h-3.5 w-3.5 shrink-0 animate-pulse text-primary" aria-hidden="true" />
          <span className="truncate text-xs font-medium">
            {name || t('Listening room')}
          </span>
          <span className="hidden shrink-0 items-center gap-1 text-[11px] text-muted-foreground xs:inline-flex sm:inline-flex">
            <Users className="h-3 w-3" aria-hidden="true" /> {listeners} {t('listening')}
          </span>
          {role === 'host' && (
            <span className="hidden rounded-full bg-primary/20 px-1.5 py-0.5 text-[10px] font-semibold text-primary sm:inline">
              {t('host')}
            </span>
          )}
        </button>

        {/* pulse buttons */}
        <div className="relative flex shrink-0 items-center">
          <AnimatePresence>
            {floats.map((p) => (
              <motion.span
                key={p.id}
                initial={reduceMotion ? { opacity: 0.9 } : { opacity: 0.9, y: 0, scale: 0.7 }}
                animate={
                  reduceMotion
                    ? { opacity: 0, transition: { duration: FLOAT_MS / 1000 } }
                    : { opacity: 0, y: -34, scale: 1.15, transition: { duration: FLOAT_MS / 1000, ease: 'easeOut' } }
                }
                exit={{ opacity: 0 }}
                className={cn('pointer-events-none absolute -top-1 left-0 select-none text-base')}
                aria-hidden="true"
              >
                {p.emoji}
              </motion.span>
            ))}
          </AnimatePresence>
          <div className="flex items-center gap-0.5" role="group" aria-label={t('React with an emoji')}>
            {PULSES.slice(0, 4).map((e) => (
              <button
                key={e}
                onClick={() => sendPulse(e)}
                className="rounded-full px-1 py-0.5 text-sm transition-transform duration-150 hover:scale-125 active:scale-95"
                aria-label={t('React {0}', [e])}
              >
                {e}
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={() => leaveRoom()}
          className="shrink-0 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          aria-label={t('Leave room')}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

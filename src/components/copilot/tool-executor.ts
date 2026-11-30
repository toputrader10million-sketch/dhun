'use client'
/* Q4.15 — Copilot tool executor: turns validated { tool, args } actions from
 * the planner into real store operations, with honest per-action feedback.
 * Contributor contract: add one case per tool id (see src/lib/copilot-tools.ts).
 */
import { toast } from 'sonner'
import { usePlayer } from '@/store/player'
import { useUi, type ViewId } from '@/store/ui'
import { useSettings } from '@/store/settings'
import { useSleepTimer } from '@/lib/sleep-timer'
import {
  APP_THEME_IDS,
  NAVIGABLE_VIEWS,
  type CopilotToolAction,
} from '@/lib/copilot-tools'
import type { MusicItem } from '@/lib/types'

/** Search the catalog the same way Explore does (ytMusic + Audius merged server-side). */
async function catalogSearch(query: string): Promise<MusicItem[]> {
  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
      signal: AbortSignal.timeout(12000),
    })
    if (!res.ok) return []
    const data = (await res.json()) as { items?: MusicItem[] }
    return Array.isArray(data.items) ? data.items : []
  } catch {
    return []
  }
}

export interface ToolResult {
  tool: string
  ok: boolean
  label: string
}

/** Current region → representative city (mirrors home-view's map, kept in sync). */
const REGION_COORDS: Record<string, { lat: number; lon: number }> = {
  BD: { lat: 23.81, lon: 90.41 },
  IN: { lat: 28.61, lon: 77.21 },
  US: { lat: 40.71, lon: -74.01 },
  GB: { lat: 51.51, lon: -0.13 },
  DE: { lat: 52.52, lon: 13.4 },
  JP: { lat: 35.68, lon: 139.69 },
}

async function playQuery(query: string): Promise<ToolResult> {
  const items = await catalogSearch(query)
  const playable = items.find((it) => it.id && (it.duration === 0 || (it.duration >= 30 && it.duration <= 1800)))
  if (!playable) {
    return { tool: 'play', ok: false, label: `No streamable match for "${query}"` }
  }
  usePlayer.getState().playItem(playable, items.slice(0, 8))
  return { tool: 'play', ok: true, label: `Playing "${playable.title.slice(0, 40)}"` }
}

async function queueQuery(query: string): Promise<ToolResult> {
  const items = await catalogSearch(query)
  const playable = items.find((it) => it.id && (it.duration === 0 || (it.duration >= 30 && it.duration <= 1800)))
  if (!playable) {
    return { tool: 'queue', ok: false, label: `No streamable match for "${query}"` }
  }
  usePlayer.getState().addToQueue(playable)
  return { tool: 'queue', ok: true, label: `Queued "${playable.title.slice(0, 40)}"` }
}

/** Community example skill: weather-matched mix, composed from core pieces. */
async function moodWeather(): Promise<ToolResult> {
  const region = useSettings.getState().region
  const coords = REGION_COORDS[region] ?? REGION_COORDS.BD
  let condition = ''
  try {
    const res = await fetch(`/api/weather?lat=${coords.lat}&lon=${coords.lon}`, {
      signal: AbortSignal.timeout(8000),
    })
    if (res.ok) {
      const data = (await res.json()) as { condition?: string }
      condition = data.condition ?? ''
    }
  } catch {
    /* honest fallback below */
  }
  const c = condition.toLowerCase()
  const query = c.includes('rain') || c.includes('storm') || c.includes('drizzle')
    ? 'cozy rainy day acoustic'
    : c.includes('clear') || c.includes('sunny')
      ? 'upbeat sunshine hits'
      : c.includes('cloud') || c.includes('overcast')
        ? 'mellow chill lofi'
        : c.includes('snow') || c.includes('fog')
          ? 'calm winter piano'
          : 'feel good evening mix'
  const played = await playQuery(query)
  return {
    tool: 'mood-weather',
    ok: played.ok,
    label: condition
      ? played.label.replace(/^Playing/, `Weather ${condition} → playing`)
      : `Weather unavailable — ${played.label.toLowerCase()}`,
  }
}

/** Execute one validated action against the live stores. Never throws. */
export async function executeToolAction(action: CopilotToolAction): Promise<ToolResult> {
  try {
    const args = (action.args ?? {}) as Record<string, unknown>
    switch (action.tool) {
      case 'play': {
        const query = typeof args.query === 'string' ? args.query.trim() : ''
        if (!query) return { tool: 'play', ok: false, label: 'Missing search query' }
        return await playQuery(query)
      }
      case 'queue': {
        const query = typeof args.query === 'string' ? args.query.trim() : ''
        if (!query) return { tool: 'queue', ok: false, label: 'Missing search query' }
        return await queueQuery(query)
      }
      case 'search': {
        const query = typeof args.query === 'string' ? args.query.trim() : ''
        if (!query) return { tool: 'search', ok: false, label: 'Missing search query' }
        useUi.getState().goSearch(query)
        return { tool: 'search', ok: true, label: `Opened search for "${query.slice(0, 40)}"` }
      }
      case 'theme': {
        const theme = typeof args.theme === 'string' ? args.theme : ''
        if (!APP_THEME_IDS.includes(theme as (typeof APP_THEME_IDS)[number])) {
          return { tool: 'theme', ok: false, label: 'Unknown theme' }
        }
        useSettings.getState().setAppTheme(theme)
        return { tool: 'theme', ok: true, label: `Theme switched to ${theme.replace(/-/g, ' ')}` }
      }
      case 'navigate': {
        const view = typeof args.view === 'string' ? args.view : ''
        if (!NAVIGABLE_VIEWS.includes(view as (typeof NAVIGABLE_VIEWS)[number])) {
          return { tool: 'navigate', ok: false, label: 'Unknown tab' }
        }
        useUi.getState().setView(view as ViewId)
        return { tool: 'navigate', ok: true, label: `Opened the ${view} tab` }
      }
      case 'sleep': {
        const timer = useSleepTimer.getState()
        if (args.mode === 'cancel' || args.minutes === 0) {
          timer.cancel()
          return { tool: 'sleep', ok: true, label: 'Sleep timer cancelled' }
        }
        if (args.mode === 'track-end') {
          timer.setTrackEnd()
          return { tool: 'sleep', ok: true, label: 'Music stops after this track' }
        }
        const minutes = typeof args.minutes === 'number' ? Math.round(args.minutes) : NaN
        if (!Number.isFinite(minutes) || minutes <= 0) {
          return { tool: 'sleep', ok: false, label: 'Specify minutes, "track-end" or cancel' }
        }
        timer.setTimed(Math.min(minutes, 240))
        return { tool: 'sleep', ok: true, label: `Sleep timer set — ${Math.min(minutes, 240)} min` }
      }
      case 'mood-weather':
        return await moodWeather()
      default:
        return { tool: action.tool, ok: false, label: 'Skill has no executor on this build' }
    }
  } catch {
    return { tool: action.tool, ok: false, label: 'Action failed — try again' }
  }
}

/** Run a plan's actions, fire one summary toast, return readable results. */
export async function executeToolActions(actions: CopilotToolAction[]): Promise<ToolResult[]> {
  const results: ToolResult[] = []
  for (const action of actions.slice(0, 2)) {
    const result = await executeToolAction(action)
    results.push(result)
  }
  if (results.length > 0) {
    const okCount = results.filter((r) => r.ok).length
    if (okCount > 0) {
      toast.success(results.filter((r) => r.ok).map((r) => r.label).join(' · '))
    }
    const failed = results.filter((r) => !r.ok)
    if (failed.length > 0) {
      toast.info(failed.map((r) => r.label).join(' · '))
    }
  }
  return results
}

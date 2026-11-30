/* Q4.15 — Dhun Copilot tool catalog (plugin-friendly skills).
 *
 * A "tool" is a declarative capability the Copilot planner can ASK the client
 * to execute: the LLM returns `{ tool, args }` actions validated against this
 * catalog; the client executor (src/components/copilot/tool-executor.ts)
 * performs them against the live stores.
 *
 * CONTRIBUTOR CONTRACT (docs/copilot-tools.md):
 *   1. Add a CopilotTool entry here — params describe the args schema the
 *      planner may emit (max 2 actions per plan, args are size-capped).
 *   2. Handle its id in executeToolAction() on the client.
 *   3. `source: 'community'` marks contributor skills; core ships 'core'.
 * No engine/model changes are needed — the manifest is injected into the
 * planner prompt automatically, and unknown tool ids are dropped safely.
 *
 * Keep descriptions LLM-friendly: one line, action-phrased, concrete.
 */

export interface CopilotToolParam {
  name: string
  type: 'string' | 'number'
  required: boolean
  description: string
  /** Allowed values (planner must pick from these when present). */
  enum?: string[]
  /** Clamp for number params. */
  min?: number
  max?: number
}

export interface CopilotTool {
  id: string
  title: string
  description: string
  params: CopilotToolParam[]
  example: string
  source: 'core' | 'community'
}

/** Valid app themes (globals.css data-app-theme blocks). */
export const APP_THEME_IDS = [
  'midnight-rose',
  'aurora',
  'sunset',
  'forest',
  'neon-night',
  'mono-pro',
  'imperial-gold',
] as const

/** Valid app views (store/ui ViewId that Copilot can navigate to). */
export const NAVIGABLE_VIEWS = ['home', 'explore', 'charts', 'library', 'network', 'settings'] as const

export const COPILOT_TOOLS: CopilotTool[] = [
  {
    id: 'play',
    title: 'Play music',
    description: 'Search the catalog and immediately play the best match. Use when the user asks to play/hear something.',
    params: [
      { name: 'query', type: 'string', required: true, description: 'Music search query (mood, artist, language, genre…)' },
    ],
    example: '{"tool":"play","args":{"query":"lofi bangla study beats"}}',
    source: 'core',
  },
  {
    id: 'queue',
    title: 'Queue a track',
    description: 'Search the catalog and append the best match to the queue without interrupting playback.',
    params: [
      { name: 'query', type: 'string', required: true, description: 'Music search query' },
    ],
    example: '{"tool":"queue","args":{"query":"Arijit Singh top song"}}',
    source: 'core',
  },
  {
    id: 'search',
    title: 'Open search',
    description: 'Navigate the user to the Explore tab with a search prefilled. Use when they want to browse rather than hear.',
    params: [
      { name: 'query', type: 'string', required: true, description: 'Search text to prefill' },
    ],
    example: '{"tool":"search","args":{"query":"Rabindra Sangeet"}}',
    source: 'core',
  },
  {
    id: 'theme',
    title: 'Switch theme',
    description: 'Apply one of the curated app themes instantly. Use when the user asks for a look/feel change.',
    params: [
      {
        name: 'theme',
        type: 'string',
        required: true,
        description: 'Theme id',
        enum: [...APP_THEME_IDS],
      },
    ],
    example: '{"tool":"theme","args":{"theme":"aurora"}}',
    source: 'core',
  },
  {
    id: 'navigate',
    title: 'Open a tab',
    description: 'Navigate to one of the app tabs (for feature tours: settings, library, charts…).',
    params: [
      { name: 'view', type: 'string', required: true, description: 'Tab id', enum: [...NAVIGABLE_VIEWS] },
    ],
    example: '{"tool":"navigate","args":{"view":"settings"}}',
    source: 'core',
  },
  {
    id: 'sleep',
    title: 'Set the sleep timer',
    description: 'Start, extend or cancel the sleep timer so playback stops automatically. minutes=0 cancels.',
    params: [
      { name: 'minutes', type: 'number', required: false, description: 'Minutes until playback stops; 0 cancels the timer', min: 0, max: 240 },
      { name: 'mode', type: 'string', required: false, description: 'Alternative to minutes: "track-end" stops after the current track', enum: ['track-end', 'cancel'] },
    ],
    example: '{"tool":"sleep","args":{"minutes":45}}',
    source: 'core',
  },
  {
    id: 'mood-weather',
    title: 'Weather-matched mix (community skill)',
    description:
      'Read the user\'s local weather (region capital via Open-Meteo) and play a mix that matches it — rainy → cozy acoustic, clear → upbeat. Contributed example skill.',
    params: [],
    example: '{"tool":"mood-weather","args":{}}',
    source: 'community',
  },
]

/** Compact manifest injected into the planner prompt. */
export function toolManifest(): string {
  return COPILOT_TOOLS.map(
    (tool) =>
      `- ${tool.id}: ${tool.description} Params: ${
        tool.params.length === 0
          ? 'none'
          : tool.params
              .map(
                (p) =>
                  `${p.name}${p.required ? '' : '?'}(${p.type}${p.enum ? `: ${p.enum.join('|')}` : ''})`
              )
              .join(', ')
      } Example: ${tool.example}`
  ).join('\n')
}

export interface CopilotToolAction {
  tool: string
  args?: Record<string, unknown>
}

const MAX_ACTIONS = 2

/** Validate planner-emitted actions against the catalog (drops unknown/oversized). */
export function validateActions(raw: unknown): CopilotToolAction[] {
  if (!Array.isArray(raw)) return []
  const out: CopilotToolAction[] = []
  const known = new Set(COPILOT_TOOLS.map((t) => t.id))
  for (const item of raw.slice(0, MAX_ACTIONS)) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    if (typeof rec.tool !== 'string' || !known.has(rec.tool)) continue
    const args: Record<string, unknown> = {}
    if (rec.args && typeof rec.args === 'object') {
      const src = rec.args as Record<string, unknown>
      for (const [k, v] of Object.entries(src)) {
        if (typeof v === 'string') args[k] = v.slice(0, 200)
        else if (typeof v === 'number' && Number.isFinite(v)) args[k] = v
      }
    }
    out.push({ tool: rec.tool, args })
  }
  return out
}

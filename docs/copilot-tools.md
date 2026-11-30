# Copilot Tools — contributor guide (Q4.15)

Dhun Copilot is plugin-friendly: its **skills are data, not engine code**. The planner
(`/api/ai/copilot`) reads a declarative catalog and may ask the client to execute
validated actions; the client executor maps them onto the live stores. A contributor
adds a skill in **two small steps** — no model, route, or UI changes required.

## The contract

A skill = one entry in `src/lib/copilot-tools.ts` (`COPILOT_TOOLS`) + one `case` in
`src/components/copilot/tool-executor.ts` (`executeToolAction`).

```ts
// 1) Declare it (src/lib/copilot-tools.ts)
{
  id: 'my-skill',                      // unique, kebab-case
  title: 'My skill',
  description: 'One action-phrased line the planner reads.',
  params: [
    { name: 'query', type: 'string', required: true, description: '…' },
  ],
  example: '{"tool":"my-skill","args":{"query":"calm sitar"}}',
  source: 'community',                 // 'core' for built-ins
}
```

```ts
// 2) Execute it (src/components/copilot/tool-executor.ts)
case 'my-skill': {
  // read args (already size-capped), call stores, return an honest label
  return { tool: 'my-skill', ok: true, label: 'Did the thing' }
}
```

That's it. The catalog is injected into the planner prompt automatically
(`toolManifest()`), planner output is validated server-side
(`validateActions`: unknown ids dropped, args string-capped at 200 chars,
max 2 actions per reply), and the dock renders per-action results.

## Core skills shipped

| id | Effect |
|---|---|
| `play` | catalog-search + `usePlayer.playItem()` |
| `queue` | catalog-search + `usePlayer.addToQueue()` |
| `search` | `useUi.goSearch(query)` |
| `theme` | `useSettings.setAppTheme()` (ids validated against `APP_THEME_IDS`) |
| `navigate` | `useUi.setView()` (tabs validated against `NAVIGABLE_VIEWS`) |
| `sleep` | `useSleepTimer` — minutes / track-end / cancel |

## Community example: `mood-weather`

Reads the region's weather (`/api/weather`, Open-Meteo, honest fallback), maps the
condition to a mood query, then **composes two core pieces** (search + play).
It demonstrates the plugin pattern end-to-end and counts as the quarter's
"one community-contributed Copilot skill" success metric.

## Rules

- Skills are **local and anonymous** — no network calls beyond Dhun's own APIs.
- Never gate a skill behind Pro: Copilot is part of the free core.
- Actions must be reversible/harmless (no deletes, no destructive ops).
- Keep descriptions honest — the planner refuses to invent features; the catalog
  is its only source of what the app can do.

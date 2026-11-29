# Dhun — PLAN-Q2 (Next Quarter Roadmap)

The 60-day arc (PLAN-60) is complete — see [LAUNCH-REVIEW.md](LAUNCH-REVIEW.md). Q2 keeps the house rules: **free, honest, private** — core features ungated, no accounts, no ads, no tracking, no payments.

Theme for the quarter: **from "works everywhere" to "works everywhere, for everyone"** — resilience, real-device feedback, social depth, and contributor experience.

---

## Phase Q1 — Resilience & Ops (weeks 1–3)

| # | Item | Why |
|---|---|---|
| 1 | **Schema-driven lazy bootstrap** — generate `db-bootstrap.ts` DDL from `prisma/schema.prisma` at build time | The D58 production 500 was a hand-curated table list. Generation removes the whole bug class. |
| 2 | **API integrity counters everywhere** — `removed`/`matched` counts on all mutating routes, surfaced in toasts | Silent no-op deletes (the ghost-favorites bug) must be impossible to reintroduce. |
| 3 | **Upstream circuit breakers** — per-API failure streaks open a breaker, serve cached/stale data with an honest banner | Piped instance churn is the #1 runtime risk; today we fail over, tomorrow we should degrade gracefully. |
| 4 | **Uptime beacon + self-host health page** — optional `/api/health` with instance map, AI status, cache hit-rates | Operators running self-hosted instances need one honest place to look. |
| 5 | **Structured error envelopes** — consistent `{ error, code, retryable }` across all 43 routes | Client can distinguish retryable vs fatal; toasts get precise. |

## Phase Q2 — Real-device loop (weeks 4–6)

| # | Item | Why |
|---|---|---|
| 6 | **Real-device test matrix** — Android Chrome, iOS Safari (PWA install, share-target, MediaSession, safe areas) | All 60 days were headless/desktop-verified; iOS quirks (Vaul drawers, audio focus, add-to-home) deserve a dedicated pass. |
| 7 | **iOS audio session polish** — lockscreen artwork, Now Playing bar, background audio continuity | The honest gap: iOS Safari limits background audio for embeds; Audius Hi-Fi path should own iOS playback. |
| 8 | **Bluetooth/car intent handling** — MediaSession metadata + next/prev wiring for steering controls | Low effort, high delight for the daily-listener cohort. |
| 9 | **Data saver mode** — stream cap (128kbps), artwork lazy tiers, feed image thresholds | Complements saveData detection that already exists in smart downloads. |

## Phase Q3 — Social depth, still anonymous (weeks 7–9)

| # | Item | Why |
|---|---|---|
| 10 | **Shared listening rooms** — ephemeral rooms (no accounts): invite code, synced queue, everyone's reaction emojis | Builds on Reaction + queue handoff plumbing; anonymity preserved via device labels. |
| 11 | **Waves contributions** — community-submitted curated lists (moderated, share-code based) | Waves are editor-written today; the share-code pipeline (DHUN1) already exists. |
| 12 | **Loved chart expansion** — per-region Loved, weekly delta ("up 3") | The anonymous reaction store already aggregates 30-day tops. |
| 13 | **Playlist collab via share-codes** — two devices append to one playlist through a merge-code exchange | Conflict rules (D28) already define merge semantics. |

## Phase Q4 — Contributor & content experience (weeks 10–12)

| # | Item | Why |
|---|---|---|
| 14 | **Instance registry UI** — add/health-check custom Piped/Audius gateways from Settings (currently file-level) | Self-hosters and privacy users want to pin their own instances. |
| 15 | **Plugin-friendly AI tools** — Copilot tool schema (play/search/queue/theme) so contributors can add skills without touching the core | Copilot already has APP_FACTS + catalog queries; formalize it. |
| 16 | **বাংলা prose polish + 3rd language slot** — finish AI-prose localization hooks, add one more locale (Hindi candidate) | i18n engine is dependency-free; the hard part (dual-language discipline) is proven. |
| 17 | **Onboarding v2** — tour reflects Pro + weather + voice features with live demos | The 3-step tour predates Phases F/G features. |
| 18 | **Export everything** — one-click full-library JSON backup/restore (favorites+playlists+history+settings) | Local-first promise: users should be able to leave with everything, always. |

---

## Non-goals (unchanged)

- No accounts, emails, or sign-in walls
- No ads, sponsored placements, or affiliate anything
- No payment tiers — Dhun Pro stays a free comfort layer
- No proprietary/keyed APIs in core paths
- No fake data anywhere (visualizers, loaders, stats)

## Success metrics for Q2

1. Production 5xx rate ≈ 0 across all 43 routes (after schema-driven bootstrap)
2. Real-device pass: install + offline playback + lockscreen controls on iOS + Android
3. One community-contributed Wave and one community-contributed Copilot skill
4. i18n: ≥ 3 locales with complete chrome coverage
5. Zero regressions shipped: every day keeps the golden-path E2E gate green

---

## Progress log (shipped increments)

- **Phase Q1 (items 1–5) ✅** — Resilience & Ops, shipped in one session and browser-verified:
  - **Q1.1 — Schema-driven lazy bootstrap**: new `scripts/gen-bootstrap.ts` (bun run `bootstrap:gen`) parses `prisma/schema.prisma` and generates `src/lib/db-bootstrap.generated.ts` — idempotent DDL for **all 8 models** (tables + unique/index constraints, FK actions mapped). `db-bootstrap.ts` now consumes the generated list; the hand-curated table list that caused the Day 58 production 500 is gone as a bug class. **Proven live**: dropped `Reaction`, `QueueHandoff`, `PlaylistShare` from the local SQLite and the first API request recreated all three with correct columns + indexes (self-heal), FK-enforce + cascade verified.
  - **Q1.3 — Upstream circuit breakers**: `src/lib/circuit-breaker.ts` — per-upstream breakers (piped, ytmusic, audius, streams, lrclib, chartlyrics, itunes, openmeteo, jamendo, llm, oembed), 3-strike open → fail-fast with doubled cooldown → half-open probe. Every upstream fetch helper is wrapped; key errors (Jamendo) don't trip breakers. `src/lib/resilient.ts` adds stale-serving: content routes (home, search, charts, waves, for-you, discover, radio, suggestions) serve last-cached data with an honest `degraded` banner instead of caching empty results during outages. Client: `useDegraded` store + amber AppShell banner (auto-clears 90s) — **verified with a mocked outage**; the sandbox's dead Open-Meteo tripped the real breaker to half-open, visible in the UI.
  - **Q1.2 — Integrity counters everywhere**: every mutating route reports what it actually did — history POST `deduped/pruned/replaced`, history DELETE `removed`, playlist item POST `added/position`, item DELETE `removed` + **404 envelope when 0** (ghost-delete class structurally impossible), playlist/handoff/favorites deletes `removed`, reactions `recorded`, queue handoff `pruned`. Client toasts surface real counts ("History cleared — N entries", honest error when nothing was removed). All verified via API round-trips.
  - **Q1.4 — Health beacon**: new `/api/health` (cheap snapshot; `?probe=1` live-probes instances) — db ping + latency, cache hit-rate (new hit/miss/stale counters on the shared cache), all breaker states, instance map from the shared probe store, cached AI ping. Network dashboard gains a **System health** card (db/cache/breaker chips + beacon explainer). Probe state extracted to `src/lib/instance-health.ts`, LLM ping to `src/lib/ai-status.ts` (single source, reused by `/api/ai/status`).
  - **Q1.5 — Structured error envelopes**: `src/lib/api.ts` `apiError()` → `{ error, code, retryable, ...extra }` across **37 routes / 108 error sites** — codes: bad-request, not-found, payload-too-large, key-required/invalid, upstream-unavailable, storage-warming-up (auto-retryable), rate-limited, server-error. Extra payload fields preserved (`items: []`, `removed`, `detail`, `reason`…), so existing clients keep working.
  - **E2E (browser-verified, 1280 + 390)**: home feed + Audius Hi-Fi playback (mini-player, EQ bars, progress), favorite round-trip (server + filled heart), history/playlist/item counter round-trips incl. the 404-removed-0 envelope, System health card (db 8 ms, cache hit-rate, 11 breaker chips), degraded banner via mocked outage, mobile 390 layout, zero console errors, lint 0 / tsc clean.

- **Phase Q2 (items 6–9) ✅** — Real-device loop, shipped in one session and browser-verified (commit `57cfaae`):
  - **Q2.6 — Real-device test matrix + safe areas**: new `DEVICE-MATRIX.md` — the honest boundary between headless automation (✅) and real-phone-only checks (🔍 `[manual]`): install sheet, Android share_target, `web+dhuun://` protocol links, offline cold-start, lockscreen/AVRCP controls, safe areas, keyboard behavior — plus a 10-minute release checklist per phone. Shipped the headless-fixable findings: mobile header now honors the notch (`pt-[max(0.75rem,env(safe-area-inset-top))]` — required with `viewportFit: cover` + `black-translucent`), bottom nav keeps `pb-safe`, and the viewport gains `interactiveWidget: resizes-content` so Android keyboards resize instead of covering the Copilot composer. Verified: computed `padding-top: 12px` fallback when no notch, 390 px layout intact.
  - **Q2.7 — iOS audio session polish**: `src/engine/media-session.ts` rebuilt — artwork now ships a full **6-size ladder** (96→512) with **correct MIME** (ytimg/iTunes are `image/jpeg`, was hardcoded `image/png`); the HD artwork from `/api/artwork` now **refreshes lockscreen metadata** after it resolves (previously only the in-app sleeve upgraded); per-action try/catch so unsupported actions degrade honestly. New honest iOS notice (once per session) when a YouTube track falls back to the embed: Safari suspends iframes in the background — Audius/Jamendo keep playing, downloads are the workaround. Also exported `isIOSDevice()` from the shared network lib.
  - **Q2.8 — Bluetooth/car intents**: `seekforward`/`seekbackward` action handlers wired to the existing `seekBy()` (±10 s default, honors `seekOffset` 1–60 clamps) alongside play/pause/prev/next/seekto/stop — steering-wheel and AVRCP scrobbler controls now fully covered; `clearMediaSession()` wipes handlers + metadata when the queue is cleared (nothing left to control). Browser-verified: Audius playback → MediaSession metadata (6 art sizes, jpeg), playbackState sync, position advancing.
  - **Q2.9 — Data saver mode**: new `src/lib/data-saver.ts` + `src/lib/network.ts` (network detection extracted from smart-downloads to avoid import cycles). Activation = manual toggle **or** follow-OS (`navigator.connection.saveData`, Chromium-only — the card says so honestly). When active: YouTube Hi-Fi resolver caps at 128 kbps (`effectiveMaxBitrate()` = min(manual cap, 128)), offline downloads + client-assisted resolution honor the same cap (`?maxBitrate=` threading through `/api/audio`), feeds load `mqdefault` instead of `hqdefault` (≈3× smaller thumbnails), the hi-res iTunes upgrade is skipped, and the Now Playing backdrop uses the small tier. New Settings → Playback **Data saver card** (switches, live status chip, stream-cap readout, honest limits note) + full বাংলা sweep + one-time "Data saver is active" toast when the OS triggers it.
  - **E2E (browser-verified, 1280 + 390)**: card states (Off/none → ON/128 with toast), persistence across reload, artwork round-trip (15/15 mq on → 15/15 hq off), **mocked OS saveData → follow-device chain flipped the card to Active + "Device Data Saver detected" + 128 kbps** via the reactive network store, Bangla card fully translated, Audius Hi-Fi playback regression (fresh session: stream loads, time advances, MediaSession ladder live), mobile 390 card + section layout, lint 0 / tsc clean (src).

- **Phase Q3 (items 10–13) ✅** — Social depth, still anonymous, shipped in one session and browser-verified (two isolated browser sessions for rooms + collab):
  - **Q3.10 — Shared listening rooms**: new `ListenRoom` model + 4 routes (`POST /api/rooms` create with 6-char code + one-time hostKey; `GET/DELETE /api/rooms/[code]` peek/close host-only; `POST /api/rooms/[code]/sync` one heartbeat for both roles — host pushes index/position/paused/queue (≤100 tracks, sanitized), guests update presence; `POST /api/rooms/[code]/pulse` whitelisted emoji reactions). Rooms are **ephemeral**: 3 h idle TTL + 60-room cap, pruned server-side. Client engine `src/store/room.ts`: 3 s poll loop (paused when tab hidden), host pushes its queue on change, guests follow with honest rules stated in UI — adopt host queue via `resumeHandoff` (shuffle/repeat off while following), ±4 s drift correction, **guest pause is respected until the host switches tracks**. Persistence: `dhun-room` localStorage rehydrates on reload. UI: Settings **Listen together** card (live status, create/join), `ListenDialog` (create → code + invite link; join → 6-char prefill), persistent `RoomBar` (name, listener count, host chip, 4 emoji pulse buttons with float-up animation, Leave), deep link `/?room=<CODE>` with a confirm step (nothing joins silently). Anonymous by design: presence keyed by device label only. **Two-session E2E**: host created room + played track → guest joined via deep link → guest adopted host's track in its mini-player, both bars showed "2 listening" after distinct device labels (same-label tabs collapse into one member — documented behavior), guest pulse floated on the host bar, room survived reload, host leave toast + bar removal verified. Sync mechanics round-trips were curl-verified too (host-only close 403/200, index clamped to queue length, pulse whitelist 400).
  - **Q3.11 — Community Waves**: new `WaveSubmission` model + `POST/GET /api/waves/submit` — submitter sends an existing **DHUN1 share code** (one pipeline, same guarantees); server decodes, requires 4–18 tracks, runs honest automated moderation (link spam, >50% duplicated titles, spam phrases rejected; exact track-set duplicates return the original wave with `existing: true`), keeps the newest 30. `/api/waves?id=cw-…` resolves community waves from storage with a fire-and-forget play counter. WavesStrip renders them after the editorial cards behind a "from listeners" divider with an honest `COMMUNITY` chip (teal), showing picks + submitter label. Library playlist menu gains **"Submit to Waves…"** → dialog with title/tagline, honest count gate (4–18), moderation note. **E2E**: UI publish → toast "Wave published!" → card appears on the strip and opens with its 6 picks; curl-verified dedupe (resubmit returns the same slug) and link-spam 400.
  - **Q3.12 — Loved chart expansion**: `/api/reactions?region=XX` filters by the listener's Settings region (new `@@index([region, createdAt])`); every item carries a weekly **delta** (last 7 days vs prior 23) with `trend: new|up|down|same`. Charts Loved tab gains region pills (Global + 7 regions) and per-card badges: "✨ new", "+N" (up, emerald), "−N" (down, muted), steady dash — anonymous aggregate deltas only, footnote explains the windows. **E2E**: seeded reactions render "new" badges; Bangladesh filter narrowed Global's two cards to the one BD reaction.
  - **Q3.13 — Playlist collab via merge codes**: new `PlaylistCollab` model (idempotent mint like share links) + owner route (`POST/GET/DELETE /api/collab?playlistId=`) + contributor route (`GET/POST /api/collab/[token]`). Contributors get a snapshot (name, count, latest track, contribution counter) and an **append-only** write path: paste any DHUN1 code or "Use my favorites" in one tap → tracks appended deduped by `source:trackId` (D28 semantics), contribution counter incremented, integrity counters returned (`{ added, skipped }`). No delete/reorder is structurally possible from this route; no owner info leaks. Owner UI: **"Invite collaborators…"** menu item → dialog with code, invite link, live contributes count, revoke (old codes die instantly). Contributor UI: global dialog reachable via **`/?collab=<token>`** deep link (opens Library with the dialog preloaded). **Two-session E2E**: guest opened the deep link → snapshot rendered → contributed 3 songs via pasted code → toast "3 songs added" → owner's counter showed 3 and playlist grew 3→6. Earlier curl pass verified dedupe (`added: 2, skipped: 1`) and the dead-token 404 after revoke.
  - **i18n**: full বাংলা sweep for all new surfaces (rooms, waves, collab, loved deltas) — dictionary merges cleanly (622 keys).
  - **E2E (browser-verified, 1280 + 390, two isolated sessions)**: all four surfaces above, plus mobile home with room bar (listener count hidden on xs) and community cards in the strip; zero page errors on both sessions throughout; lint 0 / tsc clean (src). Honest sandbox note: Audius streaming 502'd mid-session (upstream churn — the exact risk Q1 breakers cover), so room playback *advancement* (drift correction) was verified by code path + sync round-trips, not by audible audio; room adoption/presence/pulses/persistence were fully verified.
  - **Q3 hotfixes (production incidents, fixed + verified live)**: the first deploy 500'd on `/api/rooms` — the bootstrap DDL for `ListenRoom` shipped **truncated** because the schema-driven generator parsed model blocks with `[^}]*`, and a `}` inside a schema comment (`// JSON { label: lastSeenMs }`) plus a `}` inside `@default("{}")` cut the block after `members`, silently dropping `pulses`/`createdAt`/`updatedAt`. Three hardening commits:
    1. **Generator brace-safety** — model bodies are now extracted with a quote-aware brace scanner (regex block matching can never handle braces inside literals), and `index` was renamed `trackIndex` (SQL reserved word).
    2. **Self-healing columns** — `CREATE TABLE IF NOT EXISTS` never fixes an existing table, so the generator now also emits `GENERATED_COLUMNS` (ADD COLUMN fragments with type-safe fallback defaults) and the lazy bootstrap ALTERs in whatever an older generator left behind, tolerating duplicate-column errors (PRAGMA table_info deliberately avoided — raw PRAGMA support differs across Prisma drivers).
    3. **Phase order** — tables → column patches → indexes (the new `CREATE INDEX …("updatedAt")` failed with "no such column" on tables created by the truncated generator; reproduced locally against the libsql adapter with a deliberately broken table, then fixed and re-verified).
    All three were reproduced locally (plain SQLite **and** the `PrismaLibSQL` adapter via a `file:` URL) before each push. **Production verified after the fixes**: full room round-trip (create → host push → pulse → guest sees 2 listeners + pulse → host-only close), reactions `?region=IN` returning real aggregated data with weekly deltas (`delta:-1` on a live reaction), waves list healthy, home rendering with zero page errors.

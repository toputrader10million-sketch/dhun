'use client'

/**
 * Q5.19 — Command palette (⌘/Ctrl+K).
 *
 * One dialog to reach everything, like pro desktop apps:
 *  - live catalog search (debounced, YouTube) — select plays, ⊕ queues
 *  - recent searches (persisted, local-only)
 *  - navigate: every view + Now Playing + Up next
 *  - actions: play/pause, shuffle, repeat, mute, sleep timer, theme, data
 *    saver, shortcuts help
 *  - library: favorites + playlists quick-open
 *
 * Filtering is done by us (shouldFilter=false): when the query is a search
 * we show ONLY catalog results, so cmdk's client-side matcher never hides
 * real upstream results. Empty sections are simply not rendered.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioWaveform,
  BarChart3,
  Compass,
  Disc3,
  Heart,
  Home,
  Keyboard,
  Library as LibraryIcon,
  ListMusic,
  Loader2,
  Mic2,
  Network,
  Pause,
  Play,
  Plus,
  Repeat,
  Search,
  Settings as SettingsIcon,
  Shuffle,
  Timer,
} from 'lucide-react'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { usePalette } from '@/store/palette'
import { useSearches } from '@/store/searches'
import { usePlayer } from '@/store/player'
import { useUi, type ViewId } from '@/store/ui'
import { useLibrary } from '@/store/library'
import { useSettings, APP_THEMES } from '@/store/settings'
import { useSleepTimer } from '@/lib/sleep-timer'
import { useDataSaver } from '@/lib/data-saver'
import { useProSheet } from '@/components/premium/pro-sheet'
import { useShortcutsDialog } from '@/components/shortcuts-dialog'
import { useT } from '@/lib/i18n'
import { TrackImage } from '@/components/track-row'
import type { MusicItem } from '@/lib/types'

const NAV_ITEMS: Array<{ id: ViewId; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'explore', label: 'Search', icon: Compass },
  { id: 'charts', label: 'Charts', icon: BarChart3 },
  { id: 'library', label: 'Library', icon: LibraryIcon },
  { id: 'network', label: 'Network', icon: Network },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
]

export function CommandPalette() {
  const t = useT()
  const open = usePalette((s) => s.open)
  const setOpen = usePalette((s) => s.setOpen)
  // Q5.19 fix — the query lives in the store so EVERY open path (⌘K,
  // sidebar button, toggle) starts from a clean box; Radix's onOpenChange
  // never fires for external open flips.
  const query = usePalette((s) => s.query)
  const setQuery = usePalette((s) => s.setQuery)
  const [results, setResults] = useState<MusicItem[]>([])
  const [searching, setSearching] = useState(false)
  const seqRef = useRef(0)

  const recent = useSearches((s) => s.items)
  const pushSearch = useSearches((s) => s.push)
  const removeSearch = useSearches((s) => s.remove)

  const playItem = usePlayer((s) => s.playItem)
  const addToQueue = usePlayer((s) => s.addToQueue)
  const togglePlay = usePlayer((s) => s.togglePlay)
  const toggleShuffle = usePlayer((s) => s.toggleShuffle)
  const cycleRepeat = usePlayer((s) => s.cycleRepeat)
  const toggleMute = usePlayer((s) => s.toggleMute)
  const isPlaying = usePlayer((s) => s.isPlaying)
  const shuffle = usePlayer((s) => s.shuffle)

  const setView = useUi((s) => s.setView)
  const goSearch = useUi((s) => s.goSearch)
  const openNowPlaying = useUi((s) => s.openNowPlaying)
  const toggleQueue = useUi((s) => s.toggleQueue)

  const playlists = useLibrary((s) => s.playlists)
  const favorites = useLibrary((s) => s.favorites)
  const setAppTheme = useSettings((s) => s.setAppTheme)
  const setDataSaver = useSettings((s) => s.setDataSaver)
  const premium = useSettings((s) => s.premium)
  const dataSaver = useDataSaver()
  const setSleep = useSleepTimer((s) => s.setTimed)
  const sleepMode = useSleepTimer((s) => s.mode)
  const openProSheet = useProSheet((s) => s.openSheet)
  const setShortcutsOpen = useShortcutsDialog((s) => s.setOpen)

  const isSearch = query.trim().length >= 2

  // Clear async results whenever the query drops below search length —
  // handled right in the input handler (no cascading effect).
  const handleQueryChange = (v: string) => {
    setQuery(v)
    if (v.trim().length < 2) {
      setResults([])
      setSearching(false)
    }
  }

  // Debounced live catalog search (YouTube). ALL state updates happen inside
  // the timer callback (async context) — never synchronously in the effect.
  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) return
    const seq = ++seqRef.current
    const timer = setTimeout(() => {
      setSearching(true)
      fetch(`/api/search?q=${encodeURIComponent(q)}&filter=music_songs`)
        .then((r) => (r.ok ? r.json() : { items: [] }))
        .then((d) => {
          if (seqRef.current !== seq) return
          setResults(((d.items ?? []) as MusicItem[]).slice(0, 6))
        })
        .catch(() => {
          if (seqRef.current === seq) setResults([])
        })
        .finally(() => {
          if (seqRef.current === seq) setSearching(false)
        })
    }, 320)
    return () => clearTimeout(timer)
  }, [query])

  const close = () => setOpen(false)

  // Free themes only unless Pro is active — the honest gate, same as Settings.
  const themes = useMemo(() => (premium ? APP_THEMES : APP_THEMES.filter((th) => !th.pro)), [premium])

  const applyTheme = (id: string) => {
    const th = APP_THEMES.find((x) => x.id === id)
    if (!th) return
    if (th.pro && !premium) {
      openProSheet('theme-engine')
    } else {
      setAppTheme(id)
    }
    close()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogHeader className="sr-only">
        <DialogTitle>{t('Command palette')}</DialogTitle>
        <DialogDescription>
          {t('Search music, jump anywhere, or run a playback action.')}
        </DialogDescription>
      </DialogHeader>
      <DialogContent className="max-w-xl overflow-hidden p-0" showCloseButton={false}>
        <Command shouldFilter={false} loop>
          <CommandInput
            placeholder={t('Type a command or search music…')}
            value={query}
            onValueChange={handleQueryChange}
          />
          <CommandList className="max-h-[440px] dhun-scroll">
            {/* Live catalog results */}
            {isSearch ? (
              searching && results.length === 0 ? (
                <div className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground" aria-live="polite">
                  <Loader2 className="h-4 w-4 animate-spin" /> {t('Searching the catalog…')}
                </div>
              ) : results.length > 0 ? (
                <CommandGroup heading={t('Play from catalog')}>
                  {results.map((item) => (
                    <CommandItem
                      key={`${item.source}-${item.id}`}
                      value={`${item.source}-${item.id}`}
                      onSelect={() => {
                        pushSearch(query.trim())
                        playItem(item, results)
                        close()
                      }}
                    >
                      <TrackImage item={item} className="h-9 w-9" rounded="rounded-md" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{item.title}</p>
                        <p className="truncate text-xs text-muted-foreground">{item.artist}</p>
                      </div>
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={`${t('Add to queue')}: ${item.title}`}
                        className="ml-1 rounded-full p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                        onClick={(e) => {
                          e.stopPropagation()
                          addToQueue(item)
                          toastOnce(t)
                          close()
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            e.stopPropagation()
                            addToQueue(item)
                            toastOnce(t)
                            close()
                          }
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </span>
                    </CommandItem>
                  ))}
                  <CommandItem
                    value={`see-all-${query.trim()}`}
                    onSelect={() => {
                      goSearch(query.trim())
                      close()
                    }}
                  >
                    <Search className="mr-2 h-4 w-4" /> {t('See all results for "{0}"', [query.trim()])}
                  </CommandItem>
                </CommandGroup>
              ) : (
                <CommandEmpty>
                  {t('No results for "{0}"', [query.trim()])}
                </CommandEmpty>
              )
            ) : (
              <>
                {/* Recent searches */}
                {recent.length > 0 && (
                  <CommandGroup heading={t('Recent searches')}>
                    {recent.map((q) => (
                      <CommandItem
                        key={q}
                        value={`recent-${q}`}
                        onSelect={() => {
                          goSearch(q)
                          close()
                        }}
                      >
                        <Search className="mr-2 h-4 w-4 text-muted-foreground" />
                        <span className="flex-1 truncate">{q}</span>
                        <span
                          role="button"
                          tabIndex={0}
                          aria-label={`${t('Remove')}: ${q}`}
                          className="rounded-full px-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                          onClick={(e) => {
                            e.stopPropagation()
                            removeSearch(q)
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              e.stopPropagation()
                              removeSearch(q)
                            }
                          }}
                        >
                          ×
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}

                {/* Navigate */}
                <CommandGroup heading={t('Go to')}>
                  {NAV_ITEMS.map((n) => (
                    <CommandItem key={n.id} onSelect={() => { setView(n.id); close() }}>
                      <n.icon className="mr-2 h-4 w-4" /> {t(n.label)}
                    </CommandItem>
                  ))}
                  <CommandItem onSelect={() => { openNowPlaying(); close() }}>
                    <Mic2 className="mr-2 h-4 w-4" /> {t('Now Playing')}
                  </CommandItem>
                  <CommandItem onSelect={() => { toggleQueue(); close() }}>
                    <ListMusic className="mr-2 h-4 w-4" /> {t('Up next')}
                  </CommandItem>
                </CommandGroup>

                {/* Playback actions */}
                <CommandGroup heading={t('Playback')}>
                  <CommandItem onSelect={() => { togglePlay(); close() }}>
                    {isPlaying ? <Pause className="mr-2 h-4 w-4" /> : <Play className="mr-2 h-4 w-4" />}
                    {isPlaying ? t('Pause') : t('Play')}
                    <CommandShortcut>Space</CommandShortcut>
                  </CommandItem>
                  <CommandItem onSelect={() => { toggleShuffle(); close() }}>
                    <Shuffle className="mr-2 h-4 w-4" /> {shuffle ? t('Turn shuffle off') : t('Turn shuffle on')}
                    <CommandShortcut>S</CommandShortcut>
                  </CommandItem>
                  <CommandItem onSelect={() => { cycleRepeat(); close() }}>
                    <Repeat className="mr-2 h-4 w-4" /> {t('Cycle repeat mode')}
                    <CommandShortcut>R</CommandShortcut>
                  </CommandItem>
                  <CommandItem onSelect={() => { toggleMute(); close() }}>
                    <AudioWaveform className="mr-2 h-4 w-4" /> {t('Mute / unmute')}
                    <CommandShortcut>M</CommandShortcut>
                  </CommandItem>
                  <CommandItem onSelect={() => { setSleep(30); close() }}>
                    <Timer className="mr-2 h-4 w-4" />
                    {sleepMode !== 'off' ? t('Restart 30 min sleep timer') : t('Start 30 min sleep timer')}
                  </CommandItem>
                </CommandGroup>

                {/* Library quick-opens */}
                {(playlists.length > 0 || favorites.length > 0) && (
                  <CommandGroup heading={t('Your library')}>
                    <CommandItem onSelect={() => { setView('library'); close() }}>
                      <Heart className="mr-2 h-4 w-4" /> {t('Favorites')} ({favorites.length})
                    </CommandItem>
                    {playlists.slice(0, 6).map((p) => (
                      <CommandItem
                        key={p.id}
                        onSelect={() => { setView('library'); close() }}
                      >
                        <LibraryIcon className="mr-2 h-4 w-4" /> {p.name} ({p.count})
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}

                {/* Theme + settings actions */}
                <CommandGroup heading={t('Customize')}>
                  {themes.map((th) => (
                    <CommandItem key={th.id} onSelect={() => applyTheme(th.id)}>
                      <Disc3 className="mr-2 h-4 w-4" /> {t('Theme')}: {th.name}
                    </CommandItem>
                  ))}
                  <CommandItem onSelect={() => { setDataSaver(!dataSaver); close() }}>
                    <AudioWaveform className="mr-2 h-4 w-4" />
                    {dataSaver ? t('Turn data saver off') : t('Turn data saver on')}
                  </CommandItem>
                  <CommandItem onSelect={() => { setShortcutsOpen(true); close() }}>
                    <Keyboard className="mr-2 h-4 w-4" /> {t('Keyboard shortcuts')}
                    <CommandShortcut>?</CommandShortcut>
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
          {/* footer hint bar */}
          <div className="flex items-center justify-end gap-3 border-t px-4 py-2 text-[11px] text-muted-foreground">
            <span>↑↓ {t('to navigate')}</span>
            <span>↵ {t('to select')}</span>
            <span>esc {t('to close')}</span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  )
}

/** One quiet toast when queueing from the palette (shared by the ⊕ button). */
let queuedToastAt = 0
function toastOnce(t: (key: string) => string) {
  const now = Date.now()
  if (now - queuedToastAt < 1200) return
  queuedToastAt = now
  import('sonner').then(({ toast }) => toast(t('Added to queue'), { duration: 2500 }))
}

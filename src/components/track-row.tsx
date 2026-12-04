'use client'
import { memo, useState } from 'react'
import { Heart, ListPlus, ListMusic, Play, Plus, Radio, Share2, Trash2, MoreVertical, Download } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { EqBars } from '@/components/eq-bars'
import { formatDuration, formatViews } from '@/lib/format'
import type { MusicItem } from '@/lib/types'
import { usePlayer } from '@/store/player'
import { useLibrary } from '@/store/library'
import { useOffline } from '@/store/offline'
import { useUi } from '@/store/ui'
import { useDataSaver } from '@/lib/data-saver'
import { shareTrack } from '@/lib/share'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

const YT_VIDEO_ID_RE = /^[\w-]{11}$/

/**
 * Artwork with a self-healing fallback chain:
 *   stored URL → i.ytimg.com hqdefault → i.ytimg.com mqdefault → placeholder.
 * Covers items persisted before artwork normalization (dead proxy URLs).
 * Q2.9 — when Data saver is active, feeds load the mq tier (≈3× fewer bytes):
 * stored hqdefault URLs downgrade and hqdefault drops out of the chain.
 */
export function TrackImage({
  item,
  className,
  rounded = 'rounded-lg',
}: {
  item: { artwork?: string; title: string; id?: string }
  className?: string
  rounded?: string
}) {
  const saver = useDataSaver()
  const [stage, setStage] = useState(() => (item.artwork ? 0 : 1))
  const [prevKey, setPrevKey] = useState(`${item.id ?? ''}|${item.artwork}`)
  const nextKey = `${item.id ?? ''}|${item.artwork}`
  if (prevKey !== nextKey) {
    setPrevKey(nextKey)
    setStage(item.artwork ? 0 : 1)
  }

  const ytLike = !!item.id && YT_VIDEO_ID_RE.test(item.id)
  const storedArt = saver && item.artwork ? item.artwork.replace('hqdefault', 'mqdefault') : item.artwork
  const candidates: string[] = []
  if (storedArt) candidates.push(storedArt)
  if (ytLike && item.id) {
    if (!saver) candidates.push(`https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`)
    candidates.push(`https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`)
  }
  const src = stage < candidates.length ? candidates[stage] : null

  return (
    <div className={cn('relative overflow-hidden bg-muted shrink-0', rounded, className)}>
      {src ? (
        <img
          src={src}
          alt={item.title}
          loading="lazy"
          onError={() => setStage((s) => s + 1)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-muted-foreground">
          <ListMusic className="h-5 w-5" />
        </div>
      )}
    </div>
  )
}

interface TrackRowProps {
  item: MusicItem
  context?: MusicItem[]
  index?: number
  onRemove?: () => void
  trailing?: React.ReactNode
  showViews?: boolean
}

/**
 * Q5.22 — one shared body for the row's action menu, rendered twice:
 *  - the kebab DropdownMenu (explicit, always visible affordance)
 *  - the ContextMenu: right-click on desktop, LONG-PRESS on touch devices
 *    (Android fires contextmenu natively; iOS gets a 550 ms long-press
 *    with a haptic tick where supported).
 */
function TrackMenuBody({
  parts,
  item,
  fav,
  downloaded,
  downloading,
  isKnownArtist,
  onPlayNext,
  onQueue,
  onRadio,
  onShare,
  onFavorite,
  onDownload,
  onArtist,
  playlists,
  onAddToPlaylist,
  onNewPlaylist,
  onRemove,
}: {
  /** Radix menu primitives (DropdownMenuItem or ContextMenuItem, …). */
  parts: {
    Item: React.ElementType
    Separator: React.ElementType
    Sub: React.ElementType
    SubTrigger: React.ElementType
    SubContent: React.ElementType
  }
  item: MusicItem
  fav: boolean
  downloaded: boolean
  downloading: boolean
  isKnownArtist: boolean
  onPlayNext: () => void
  onQueue: () => void
  onRadio: () => void
  onShare: () => void
  onFavorite: () => void
  onDownload: () => void
  onArtist: () => void
  playlists: { id: string; name: string }[]
  onAddToPlaylist: (id: string, name: string) => void
  onNewPlaylist: () => void
  onRemove?: () => void
}) {
  const { Item, Separator, Sub, SubTrigger, SubContent } = parts
  return (
    <>
      <Item onSelect={onPlayNext}>
        <ListPlus className="mr-2 h-4 w-4" /> Play next
      </Item>
      <Item onSelect={onQueue}>
        <Plus className="mr-2 h-4 w-4" /> Add to queue
      </Item>
      <Item onSelect={onRadio}>
        <Radio className="mr-2 h-4 w-4" /> Start radio
      </Item>
      {isKnownArtist && (
        <Item onSelect={onArtist}>
          <ListMusic className="mr-2 h-4 w-4" /> Go to artist
        </Item>
      )}
      <Item onSelect={onShare}>
        <Share2 className="mr-2 h-4 w-4" /> Share
      </Item>
      <Item onSelect={onFavorite}>
        <Heart className={cn('mr-2 h-4 w-4', fav && 'fill-current text-primary')} />
        {fav ? 'Remove favorite' : 'Save to favorites'}
      </Item>
      <Item onSelect={onDownload}>
        <Download className={cn('mr-2 h-4 w-4', downloaded && 'text-primary fill-current')} />
        {downloading ? 'Downloading…' : downloaded ? 'Remove offline download' : 'Download for offline'}
      </Item>
      <Separator />
      <Sub>
        <SubTrigger>
          <ListMusic className="mr-2 h-4 w-4" /> Add to playlist
        </SubTrigger>
        <SubContent className="max-h-64 overflow-y-auto dhun-scroll">
          {playlists.length === 0 ? (
            <Item disabled>No playlists yet</Item>
          ) : (
            playlists.map((p) => (
              <Item key={p.id} onSelect={() => onAddToPlaylist(p.id, p.name)}>
                {p.name}
              </Item>
            ))
          )}
          <Separator />
          <Item onSelect={onNewPlaylist}>
            <Plus className="mr-2 h-4 w-4" /> New playlist…
          </Item>
        </SubContent>
      </Sub>
      {onRemove && (
        <>
          <Separator />
          <Item onSelect={onRemove} className="text-destructive focus:text-destructive">
            <Trash2 className="mr-2 h-4 w-4" /> Remove
          </Item>
        </>
      )}
    </>
  )
}

interface TrackRowProps {
  item: MusicItem
  context?: MusicItem[]
  index?: number
  onRemove?: () => void
  trailing?: React.ReactNode
  showViews?: boolean
}

export const TrackRow = memo(function TrackRow({
  item,
  context,
  index,
  onRemove,
  trailing,
  showViews,
}: TrackRowProps) {
  const playItem = usePlayer((s) => s.playItem)
  const addToQueue = usePlayer((s) => s.addToQueue)
  const playNext = usePlayer((s) => s.playNext)
  const startRadio = usePlayer((s) => s.startRadio)
  const currentId = usePlayer((s) => (s.queue[s.index]?.id ?? null))
  const isPlaying = usePlayer((s) => s.isPlaying)
  const isCurrent = currentId === item.id
  const { isFavorite, toggleFavorite, playlists, addToPlaylist, createPlaylist } = useLibrary()
  const downloaded = useOffline((s) => s.isDownloaded(item.id))
  const downloading = useOffline((s) => s.isDownloading(item.id))
  const downloadOffline = useOffline((s) => s.download)
  const removeOffline = useOffline((s) => s.remove)

  const fav = isFavorite(item.id)
  const openArtist = useUi((s) => s.openArtist)
  const isKnownArtist = !!item.artist && !/^unknown/i.test(item.artist) && item.artist.length < 80

  // Q5.22 — Radix's ContextMenuTrigger handles touch long-press natively
  // (700 ms on pointerdown for touch/pen pointers, with WebkitTouchCallout
  // suppression), so desktop right-click and mobile long-press both open
  // the same menu with zero custom plumbing.

  const handleShare = async () => {
    const res = await shareTrack({ title: item.title, artist: item.artist })
    if (res === 'copied') {
      toast.success('Link copied', { description: `${item.title} — ${item.artist}` })
    } else if (res === 'failed') {
      toast.error('Could not share', {
        description: 'Sharing is not supported on this device.',
      })
    }
  }

  const handleNewPlaylist = async () => {
    const id = await createPlaylist(`New ${new Date().toLocaleDateString()}`)
    if (id) addToPlaylist(id, 'Playlist', item)
  }

  const menuBodyProps = {
    item,
    fav,
    downloaded,
    downloading,
    isKnownArtist,
    onPlayNext: () => playNext(item),
    onQueue: () => addToQueue(item),
    onRadio: () => startRadio(),
    onShare: handleShare,
    onFavorite: () => toggleFavorite(item),
    onDownload: () => {
      if (downloaded) removeOffline(item.id)
      else downloadOffline(item, item.source === 'au' ? 'au' : 'yt')
    },
    onArtist: () => openArtist(item.artist),
    playlists,
    onAddToPlaylist: (pid: string, pname: string) => addToPlaylist(pid, pname, item),
    onNewPlaylist: handleNewPlaylist,
    onRemove,
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          className={cn(
            'group flex items-center gap-3 rounded-xl p-2 transition-[background-color,transform] duration-150 ease-out hover:bg-accent/60 active:scale-[0.985] cursor-pointer select-none',
            isCurrent && 'bg-accent'
          )}
          onClick={() => playItem(item, context)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              playItem(item, context)
            }
          }}
          aria-label={`Play ${item.title}`}
        >
          <span className="relative hidden sm:flex w-5 justify-center text-xs text-muted-foreground tabular-nums shrink-0">
            {isCurrent ? (
              <EqBars paused={!isPlaying} />
            ) : (
              <>
                <span className="group-hover:hidden">{index !== undefined ? index + 1 : ''}</span>
                <Play className="hidden group-hover:block h-3.5 w-3.5 fill-current" />
              </>
            )}
          </span>

          <TrackImage item={item} className="h-11 w-11" rounded="rounded-md" />

          <div className="min-w-0 flex-1">
            <p className={cn('truncate text-sm font-medium', isCurrent && 'text-primary')}>
              {item.title}
            </p>
            {isKnownArtist ? (
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  openArtist(item.artist)
                }}
                className="truncate max-w-full text-left text-xs text-muted-foreground hover:text-foreground hover:underline underline-offset-2"
                aria-label={`Open artist page: ${item.artist}`}
                title={`Open artist page: ${item.artist}`}
              >
                {item.artist}
                {showViews && item.views ? ` • ${formatViews(item.views)}` : ''}
              </button>
            ) : (
              <p className="truncate text-xs text-muted-foreground">
                {item.artist}
                {showViews && item.views ? ` • ${formatViews(item.views)}` : ''}
              </p>
            )}
          </div>

          {trailing}

          <span className="text-xs text-muted-foreground tabular-nums shrink-0">
            {formatDuration(item.duration)}
          </span>

          <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-accent focus:outline-none"
                  aria-label={`More options for ${item.title}`}
                >
                  <MoreVertical className="h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <TrackMenuBody
                  parts={{
                    Item: DropdownMenuItem,
                    Separator: DropdownMenuSeparator,
                    Sub: DropdownMenuSub,
                    SubTrigger: DropdownMenuSubTrigger,
                    SubContent: DropdownMenuSubContent,
                  }}
                  {...menuBodyProps}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </ContextMenuTrigger>
      {/* Q5.22 — right-click (desktop) / long-press (mobile) opens the same actions */}
      <ContextMenuContent className="w-52">
        <TrackMenuBody
          parts={{
            Item: ContextMenuItem,
            Separator: ContextMenuSeparator,
            Sub: ContextMenuSub,
            SubTrigger: ContextMenuSubTrigger,
            SubContent: ContextMenuSubContent,
          }}
          {...menuBodyProps}
        />
      </ContextMenuContent>
    </ContextMenu>
  )
})

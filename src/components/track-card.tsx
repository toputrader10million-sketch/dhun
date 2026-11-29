'use client'
import { memo } from 'react'
import { Play } from 'lucide-react'
import { TrackImage } from './track-row'
import { Skeleton } from '@/components/ui/skeleton'
import type { MusicItem } from '@/lib/types'
import { usePlayer } from '@/store/player'
import { useUi } from '@/store/ui'
import { cn } from '@/lib/utils'

interface TrackCardProps {
  item: MusicItem
  context?: MusicItem[]
  size?: 'md' | 'lg'
  /** Optional small chip pinned to the artwork's top-left (e.g. Loved deltas). */
  badge?: React.ReactNode
}

export const TrackCard = memo(function TrackCard({ item, context, size = 'md', badge }: TrackCardProps) {
  const playItem = usePlayer((s) => s.playItem)
  const currentId = usePlayer((s) => s.queue[s.index]?.id ?? null)
  const isCurrent = currentId === item.id
  const w = size === 'lg' ? 'w-44 sm:w-48' : 'w-36 sm:w-40'

  return (
    <button
      className={cn('group shrink-0 text-left transition-transform duration-150 ease-out active:scale-[0.97]', w)}
      onClick={() => playItem(item, context)}
      aria-label={`Play ${item.title}`}
    >
      <div className="relative rounded-2xl transition-[transform,box-shadow] duration-200 ease-out group-hover:-translate-y-1 group-hover:shadow-xl group-hover:shadow-primary/10">
        <TrackImage item={item} className={cn('aspect-square w-full', w && 'w-full')} rounded="rounded-xl" />
        {badge && (
          <span className="absolute left-1.5 top-1.5 z-10 rounded-full bg-background/85 px-2 py-0.5 text-[10px] font-bold tabular-nums shadow-sm">
            {badge}
          </span>
        )}
        <div className="absolute bottom-2 right-2 rounded-full bg-primary text-primary-foreground p-2.5 shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all">
          <Play className="h-4 w-4 fill-current" />
        </div>
      </div>
      <p
        className={cn(
          'mt-2 line-clamp-2 text-sm font-medium leading-tight',
          isCurrent && 'text-primary'
        )}
      >
        {item.title}
      </p>
      {/* Artist name doubles as the artist-page link (Day 29) */}
      <span
        role="link"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation()
          if (item.artist && !/^unknown/i.test(item.artist)) useUi.getState().openArtist(item.artist)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            e.stopPropagation()
            if (item.artist && !/^unknown/i.test(item.artist)) useUi.getState().openArtist(item.artist)
          }
        }}
        className="mt-0.5 block truncate text-xs text-muted-foreground hover:text-foreground hover:underline underline-offset-2"
        aria-label={`Open artist page: ${item.artist}`}
      >
        {item.artist}
      </span>
    </button>
  )
})

export function TrackCardRow({
  title,
  items,
  onPlayAll,
  loading,
  badge,
}: {
  title: string
  items: MusicItem[]
  onPlayAll?: () => void
  loading?: boolean
  /** Optional badge factory — receives the item and its index. */
  badge?: (item: MusicItem, index: number) => React.ReactNode
}) {
  if (loading) {
    return (
      <section className="mb-8">
        <Skeleton className="mb-3 h-5 w-40" />
        <div className="flex gap-4 overflow-hidden">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="w-36 sm:w-40 shrink-0">
              <Skeleton className="aspect-square w-full rounded-xl" />
              <Skeleton className="mt-2 h-4 w-3/4" />
              <Skeleton className="mt-1 h-3 w-1/2" />
            </div>
          ))}
        </div>
      </section>
    )
  }
  if (items.length === 0) return null
  return (
    <section className="mb-8" aria-label={title}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold">{title}</h2>
        {onPlayAll && (
          <button
            onClick={onPlayAll}
            className="rounded-full bg-accent px-3 py-1 text-xs font-medium transition-[background-color,transform] duration-150 hover:bg-accent/80 active:scale-95"
          >
            Play all
          </button>
        )}
      </div>
      <div className="flex gap-4 overflow-x-auto pb-2 dhun-scroll -mx-1 px-1">
        {items.map((item, i) => (
          <TrackCard key={`${item.id}-${i}`} item={item} context={items} badge={badge?.(item, i)} />
        ))}
      </div>
    </section>
  )
}

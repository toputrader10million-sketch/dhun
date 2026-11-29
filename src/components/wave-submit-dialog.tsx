'use client'

/**
 * Q3.11 — submit a playlist to Waves. The playlist is encoded as a DHUN1
 * share code (the same pipeline friends already exchange) and posted to
 * /api/waves/submit, where it is auto-moderated (4–18 tracks, no link spam,
 * no duplicated track-sets) and published as a community wave.
 */

import { useState } from 'react'
import { Loader2, Waves, Info } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useT } from '@/lib/i18n'
import { encodePlaylistCode } from '@/lib/playlist-code'
import { getDeviceLabel } from '@/lib/device'

export function WaveSubmitDialog({
  open,
  onOpenChange,
  playlist,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  playlist: {
    name: string
    items: { trackId: string; title: string; artist: string; artwork?: string | null; duration?: number; source?: string }[]
  } | null
}) {
  const t = useT()
  const [title, setTitle] = useState('')
  const [tagline, setTagline] = useState('')
  const [busy, setBusy] = useState(false)

  const count = playlist?.items.length ?? 0
  const canSubmit = count >= 4 && count <= 18 && title.trim().length >= 3

  const submit = async () => {
    if (!playlist) return
    setBusy(true)
    try {
      const code = encodePlaylistCode({
        name: playlist.name,
        items: playlist.items.map((it) => ({
          trackId: it.trackId,
          title: it.title,
          artist: it.artist,
          artwork: it.artwork ?? null,
          duration: it.duration ?? 0,
          source: it.source ?? 'yt',
        })),
      })
      const res = await fetch('/api/waves/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // Server decodes the code itself — one pipeline, same guarantees.
          code,
          title: title.trim(),
          tagline: tagline.trim(),
          label: getDeviceLabel(),
        }),
      })
      const d = await res.json()
      if (!res.ok) {
        toast.error(d.error || t('Could not submit the wave'))
        return
      }
      if (d.existing) {
        toast.info(t('This exact track list is already a wave'), {
          description: t('Duplicates are skipped — find it in the Waves strip as "{0}".', [title.trim()]),
        })
      } else {
        toast.success(t('Wave published!'), {
          description: t('"{0}" is now live in the Waves strip for everyone.', [title.trim()]),
        })
      }
      onOpenChange(false)
      setTitle('')
      setTagline('')
    } catch {
      toast.error(t('Network problem — try again'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Waves className="h-4 w-4 text-primary" aria-hidden="true" /> {t('Submit to Waves')}
          </DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          {t('Share "{0}" with every Dhun listener as a community wave. It stays anonymous — only your device label appears.', [playlist?.name ?? ''])}
        </p>
        <div className="rounded-xl bg-accent/40 p-3">
          <p className="text-sm font-semibold">{playlist?.name}</p>
          <p className="text-xs text-muted-foreground">{count} songs</p>
        </div>
        {count < 4 || count > 18 ? (
          <p className="flex items-start gap-1.5 rounded-xl bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t('Waves need 4–18 tracks — trim or extend the playlist first (currently {0}).', [count])}
          </p>
        ) : (
          <div className="space-y-3">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 60))}
              placeholder={t('Wave title (e.g. "Monsoon evenings")')}
              maxLength={60}
              aria-label={t('Wave title')}
            />
            <Input
              value={tagline}
              onChange={(e) => setTagline(e.target.value.slice(0, 90))}
              placeholder={t('One-line vibe (optional)')}
              maxLength={90}
              aria-label={t('Wave tagline')}
            />
            <Button disabled={!canSubmit || busy} onClick={() => void submit()} className="w-full gap-1.5 rounded-full">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} {t('Publish wave')}
            </Button>
            <p className="text-[11px] text-muted-foreground">
              {t('Automated checks keep Waves clean: 4–18 distinct songs, no links, exact duplicates return the original wave. The newest 30 community waves stay live.')}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

'use client'

/**
 * Q3.13 — playlist collab dialogs.
 *  - CollabInviteDialog (owner): mint/copy/revoke the merge code; shows how
 *    many tracks collaborators have appended.
 *  - CollabContributeDialog (contributor): paste or receive a merge code,
 *    see an honest snapshot, then append tracks (from favorites or a DHUN1
 *    code). Append-only — contributors can never delete or reorder.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Users, Copy, Trash2, HandHeart, FileUp, ClipboardPaste, Check } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { useUi } from '@/store/ui'
import { useLibrary } from '@/store/library'
import { decodePlaylistCode, encodePlaylistCode } from '@/lib/playlist-code'
import { useT } from '@/lib/i18n'
import { getDeviceLabel } from '@/lib/device'

// ---- owner side -------------------------------------------------------------

interface CollabInviteDialogProps {
  playlistId: string
  playlistName: string
  open: boolean
  onOpenChange: (v: boolean) => void
}

export function CollabInviteDialog({ playlistId, playlistName, open, onOpenChange }: CollabInviteDialogProps) {
  const t = useT()
  const [token, setToken] = useState<string | null>(null)
  const [contributes, setContributes] = useState(0)
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    if (!open) return
    setLoading(true)
    try {
      const res = await fetch(`/api/collab?playlistId=${encodeURIComponent(playlistId)}`, {
        method: 'POST',
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error)
      setToken(d.token)
      setContributes(d.contributes ?? 0)
    } catch {
      toast.error(t('Could not mint a collab code — try again later'))
    } finally {
      setLoading(false)
    }
  }, [open, playlistId, t])

  useEffect(() => {
    if (open) void load()
    else {
      setToken(null)
      setCopied(false)
    }
  }, [open, load])

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      toast.success(t('{0} copied', [what]))
    } catch {
      toast.error(t('Copy failed'))
    }
  }

  const revoke = async () => {
    try {
      const res = await fetch(`/api/collab?playlistId=${encodeURIComponent(playlistId)}`, { method: 'DELETE' })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error)
      toast.success(t('Collab code revoked'), { description: t('Old codes stop working immediately.') })
      setToken(null)
    } catch {
      toast.error(t('Could not revoke the code'))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" aria-hidden="true" /> {t('Invite collaborators')}
          </DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          {t('Share the merge code and friends can add songs to "{0}" — they can never delete or reorder anything, and duplicates are skipped automatically.', [playlistName])}
        </p>
        {loading ? (
          <div className="space-y-2 py-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : token ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-accent/40 p-3 text-center">
              <p className="font-mono text-lg font-bold tracking-widest">{token}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {contributes > 0
                  ? t('{0} songs added by collaborators so far', [contributes])
                  : t('No contributions yet')}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="flex-1 rounded-full gap-1.5" onClick={() => copy(token, t('Collab code'))}>
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {t('Copy code')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="flex-1 rounded-full gap-1.5"
                onClick={() => copy(`${window.location.origin}/?collab=${token}`, t('Invite link'))}
              >
                <HandHeart className="h-3.5 w-3.5" /> {t('Copy invite link')}
              </Button>
            </div>
            <Button variant="destructive" size="sm" className="w-full rounded-full gap-1.5" onClick={() => void revoke()}>
              <Trash2 className="h-3.5 w-3.5" /> {t('Revoke code')}
            </Button>
          </div>
        ) : (
          <Button className="w-full rounded-full" onClick={() => void load()}>
            {t('Mint a collab code')}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ---- contributor side -------------------------------------------------------

interface CollabSnapshot {
  name: string
  count: number
  contributes: number
  updatedAt: string
  items: { trackId: string; title: string; artist: string; source?: string }[]
}

export function CollabContributeDialog() {
  const t = useT()
  const token = useUi((s) => s.collabToken)
  const closeCollab = useUi((s) => s.closeCollab)
  const open = !!token

  const [snapshot, setSnapshot] = useState<CollabSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [contributing, setContributing] = useState(false)
  const [code, setCode] = useState('')
  const [codePreview, setCodePreview] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const reset = () => {
    setSnapshot(null)
    setError(null)
    setCode('')
    setCodePreview(null)
  }

  useEffect(() => {
    if (!open || !token) {
      reset()
      return
    }
    setLoading(true)
    setError(null)
    fetch(`/api/collab/${encodeURIComponent(token)}`)
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) {
          setError(d.error || 'That collab code is no longer active')
          return
        }
        setSnapshot(d)
      })
      .catch(() => setError('Network problem — try again'))
      .finally(() => setLoading(false))
  }, [open, token])

  const analyze = (text: string) => {
    setCode(text)
    setCodePreview(null)
    const res = decodePlaylistCode(text)
    if (res.ok && res.data) setCodePreview(res.data.name)
  }

  const useFavorites = () => {
    const favs = useLibrary.getState().favorites
    if (favs.length === 0) {
      toast.error(t('No favorites yet — love some songs first'))
      return
    }
    const payload = encodePlaylistCode({
      name: 'Favorites',
      items: favs.slice(0, 500).map((f) => ({
        trackId: f.trackId,
        title: f.title,
        artist: f.artist,
        artwork: f.artwork,
        duration: f.duration,
        source: f.source,
      })),
    })
    analyze(payload)
    toast.success(t('Favorites loaded — {0} songs ready', [favs.length]))
  }

  const contribute = async () => {
    if (!token || !code.trim()) return
    setContributing(true)
    try {
      const res = await fetch(`/api/collab/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      })
      const d = await res.json()
      if (!res.ok) {
        toast.error(d.error || t('Could not contribute'))
        return
      }
      toast.success(
        d.added > 0
          ? t('{0} songs added', [d.added])
          : t('Nothing new to add'),
        {
          description:
            d.skipped > 0
              ? t('{0} duplicates were skipped — the playlist stays clean.', [d.skipped])
              : undefined,
        }
      )
      closeCollab()
    } catch {
      toast.error(t('Network problem — try again'))
    } finally {
      setContributing(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && closeCollab()}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <HandHeart className="h-4 w-4 text-primary" aria-hidden="true" /> {t('Add to a shared playlist')}
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="space-y-2 py-2">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : snapshot ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-accent/40 p-3">
              <p className="text-sm font-semibold">{snapshot.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t('{0} songs', [snapshot.count])}
                {snapshot.contributes > 0 && ` · ${t('{0} added by collaborators', [snapshot.contributes])}`}
              </p>
              {snapshot.items[0] && (
                <p className="mt-1 truncate text-[11px] text-muted-foreground">
                  {t('Latest')}: {snapshot.items[snapshot.items.length - 1]?.title.slice(0, 40)}
                </p>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {t('Pick what to contribute — favorites in one tap, or paste any Dhun share code. Append-only: nothing gets deleted or reordered.')}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="rounded-full gap-1.5" onClick={useFavorites}>
                <HandHeart className="h-3.5 w-3.5" /> {t('Use my favorites')}
              </Button>
              <Button variant="outline" size="sm" className="rounded-full gap-1.5" onClick={() => fileRef.current?.click()}>
                <FileUp className="h-3.5 w-3.5" /> {t('Open file…')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full gap-1.5"
                onClick={async () => {
                  try {
                    analyze(await navigator.clipboard.readText())
                  } catch {
                    toast.error(t('Clipboard read blocked — paste manually'))
                  }
                }}
              >
                <ClipboardPaste className="h-3.5 w-3.5" /> {t('Paste')}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (file) analyze(await file.text())
                  e.target.value = ''
                }}
              />
            </div>
            <Textarea
              value={code}
              onChange={(e) => analyze(e.target.value)}
              placeholder="DHUN1.xxxxxxxxxxxx"
              className="min-h-20 font-mono text-xs"
              aria-label="Share code to contribute"
            />
            {codePreview && (
              <p className="text-[11px] text-muted-foreground">
                {t('Ready to contribute from "{0}"', [codePreview])}
              </p>
            )}
            <Button disabled={!codePreview || contributing} onClick={() => void contribute()} className="w-full gap-1.5 rounded-full">
              {contributing && <Loader2 className="h-4 w-4 animate-spin" />}
              {contributing ? t('Adding…') : t('Add to the playlist')}
            </Button>
            <p className="text-[11px] text-muted-foreground">{t('You contribute as "{0}" — a device label, not an account.', [getDeviceLabel()])}</p>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

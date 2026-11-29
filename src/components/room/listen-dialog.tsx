'use client'

/**
 * Q3.10 — listening-room dialog: create a room or join with a code.
 * Also handles /?room=<code> invites (prefilled join with a confirm step —
 * nothing happens silently).
 */

import { useState } from 'react'
import { Loader2, Radio, Users, Copy, LogIn, Crown, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useUi } from '@/store/ui'
import { useRoom } from '@/store/room'
import { useT } from '@/lib/i18n'

export function ListenDialog() {
  const t = useT()
  const open = useUi((s) => s.listenOpen)
  const invite = useUi((s) => s.roomInvite)
  const closeListen = useUi((s) => s.closeListen)
  const room = useRoom()

  const [tab, setTab] = useState<'create' | 'join'>('create')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [created, setCreated] = useState<{ code: string } | null>(null)
  const [busy, setBusy] = useState(false)

  // React-documented "adjust state when a prop changes" pattern: a room invite
  // (deep link /?room=CODE) preselects the join tab with the code filled in.
  const [prevInvite, setPrevInvite] = useState<string | null>(invite)
  if (invite !== prevInvite) {
    setPrevInvite(invite)
    if (invite) {
      setTab('join')
      setCode(invite.toUpperCase())
    }
  }

  const resetAndClose = () => {
    closeListen()
    setCreated(null)
    setName('')
    setCode('')
    setBusy(false)
  }

  const onCreate = async () => {
    setBusy(true)
    const ok = await room.createRoom(name.trim() || t('Listening room'))
    setBusy(false)
    if (ok) {
      toast.success(t('Room is live'), { description: t('Share the code with friends — they join with it.') })
    }
  }

  const onJoin = async () => {
    setBusy(true)
    const ok = await room.joinRoom(code)
    setBusy(false)
    if (ok) {
      toast.success(t('You joined the room'), {
        description: t("The host's queue takes over — leave anytime."),
      })
    }
  }

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(t('{0} copied', [what]))
    } catch {
      toast.error(t('Copy failed'))
    }
  }

  const active = room.status === 'active' && room.code

  return (
    <Dialog open={open} onOpenChange={(v) => !v && resetAndClose()}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-primary" aria-hidden="true" /> {t('Listen together')}
          </DialogTitle>
        </DialogHeader>

        {active ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-accent/40 p-4">
              <p className="text-sm font-semibold">{room.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {room.role === 'host' ? (
                  <span className="inline-flex items-center gap-1">
                    <Crown className="h-3 w-3 text-primary" aria-hidden="true" /> {t('You are the host')}
                  </span>
                ) : (
                  <span>
                    {t('Host')}: {room.hostLabel}
                  </span>
                )}
                {' · '}
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3 w-3" aria-hidden="true" />
                  {room.listeners} {t('listening')}
                </span>
              </p>
              {room.queue[room.index] && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {t('Now')}: {room.queue[room.index].title.slice(0, 44)}
                </p>
              )}
            </div>
            {room.role === 'host' && (
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="flex-1 rounded-full gap-1.5" onClick={() => copy(room.code ?? '', t('Room code'))}>
                  <Copy className="h-3.5 w-3.5" /> {t('Copy code')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 rounded-full gap-1.5"
                  onClick={() => copy(`${window.location.origin}/?room=${room.code}`, t('Invite link'))}
                >
                  <LogIn className="h-3.5 w-3.5" /> {t('Copy invite link')}
                </Button>
              </div>
            )}
            {room.role === 'host' && (
              <Button variant="destructive" size="sm" className="w-full rounded-full" onClick={() => void room.closeRoom()}>
                {t('Close room for everyone')}
              </Button>
            )}
            <Button variant="secondary" size="sm" className="w-full rounded-full" onClick={() => room.leaveRoom()}>
              {t('Leave room')}
            </Button>
            <p className="text-[11px] text-muted-foreground">
              {t('Rooms sync every ~3 seconds — great for hanging out, not for DJ precision. No accounts: only device labels are visible.')}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2" role="tablist" aria-label={t('Create or join')}>
              {(['create', 'join'] as const).map((k) => (
                <button
                  key={k}
                  role="tab"
                  aria-selected={tab === k}
                  onClick={() => setTab(k)}
                  className={`flex-1 rounded-full px-3 py-1.5 text-sm font-medium transition-[background-color] ${
                    tab === k ? 'bg-primary text-primary-foreground' : 'bg-accent hover:bg-accent/70'
                  }`}
                >
                  {k === 'create' ? t('Create a room') : t('Join with code')}
                </button>
              ))}
            </div>

            {tab === 'create' ? (
              <>
                <p className="text-xs text-muted-foreground">
                  {t('Start a room from whatever is playing on this device. Friends who join hear the same queue in their own app.')}
                </p>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('Room name (optional)')}
                  maxLength={60}
                  aria-label={t('Room name')}
                />
                <Button disabled={busy} onClick={() => void onCreate()} className="w-full gap-1.5 rounded-full">
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} {t('Create room')}
                </Button>
              </>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">
                  {t('Ask the host for their 6-character code, or tap an invite link.') }
                </p>
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                  placeholder="ABC123"
                  className="text-center font-mono text-lg tracking-[0.3em]"
                  maxLength={6}
                  aria-label={t('Room code')}
                  inputMode="text"
                />
                <Button disabled={busy || code.length < 4} onClick={() => void onJoin()} className="w-full gap-1.5 rounded-full">
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} {t('Join room')}
                </Button>
              </>
            )}

            {room.error && <p className="text-xs text-destructive">{room.error}</p>}

            <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              {t('Anonymous by design — no accounts, no sign-in, only a device label you control in Settings.')}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

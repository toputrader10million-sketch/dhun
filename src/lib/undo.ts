'use client'
import { toast } from 'sonner'

/**
 * Q5.20 — Undo for destructive actions.
 *
 * Every irreversible-feeling action gets an honest toast with a working
 * Undo button (8 s window). The undo callback is a plain closure — it
 * restores the exact state captured *before* the action ran, so undo
 * never guesses.
 *
 * Rules:
 *  - Undo must restore the FULL previous state (queue + index), not "re-add
 *    an item somewhere".
 *  - If the undo itself fails, say so honestly (error toast).
 *  - One toast per action; a second action does not stack undos (the old
 *    toast simply times out).
 */
export function withUndo(opts: {
  message: string
  description?: string
  /** Undo callback — restores the state captured before the action. */
  undo: () => void | Promise<void>
  /** Toast duration in ms (default 8000). */
  duration?: number
}) {
  let done = false
  const toastId = toast(opts.message, {
    description: opts.description,
    duration: opts.duration ?? 8000,
    action: {
      label: 'Undo',
      onClick: () => {
        if (done) return
        done = true
        try {
          const r = opts.undo()
          if (r instanceof Promise) {
            r.then(() => toast.success('Restored')).catch(() => {
              toast.error('Could not undo', { description: 'The action already happened — restore failed.' })
            })
          } else {
            toast.success('Restored')
          }
        } catch {
          toast.error('Could not undo')
        }
      },
    },
  })
  return toastId
}

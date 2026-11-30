'use client'
/* Q4.14 — Custom gateway registry (client, persisted).
 *
 * Users (self-hosters, privacy-minded listeners) can pin their own free
 * Piped/Audius gateways. Storage is LOCAL ONLY — the list travels per-request
 * as a validated `?inst=` param on the routes that resolve streams and run
 * health checks, never stored server-side.
 *
 * Custom Piped gateways are tried FIRST for Hi-Fi stream resolution and
 * client-assisted downloads; custom Audius hosts are tried first for the
 * Audius stream proxy. Content search keeps using the built-in fleet (stated
 * honestly in the settings card).
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  validateInstanceUrl,
  encodeInstancesParam,
  INSTANCE_LIMITS,
  type CustomInstance,
} from '@/lib/instance-registry'

interface InstancesState {
  /** Custom Piped API gateways (tried before the built-in fleet). */
  customPiped: string[]
  /** Custom Audius discovery hosts (tried before auto-discovery). */
  customAudius: string[]
  /** One gateway pinned to the front of the resolution order (or null). */
  pin: string | null
  addPiped: (raw: string) => { ok: boolean; reason?: string }
  removePiped: (url: string) => void
  addAudius: (raw: string) => { ok: boolean; reason?: string }
  removeAudius: (url: string) => void
  setPin: (url: string | null) => void
  /** Restore from a full backup (already-validated entries only). */
  restore: (p: { customPiped?: string[]; customAudius?: string[]; pin?: string | null }) => void
}

const REASON_KEY: Record<string, string> = {
  format: 'Not a bare API gateway URL (https://host — no paths or credentials)',
  insecure: 'Only https:// gateways are accepted',
  private: 'Private, local and IP-address gateways are not allowed',
  'too-long': 'URL is too long',
}

export const useInstances = create<InstancesState>()(
  persist(
    (set, get) => ({
      customPiped: [],
      customAudius: [],
      pin: null,
      addPiped: (raw) => {
        const { url, reason } = validateInstanceUrl(raw)
        if (!url) return { ok: false, reason: REASON_KEY[reason ?? 'format'] ?? 'Invalid URL' }
        const cur = get().customPiped
        if (cur.includes(url)) return { ok: false, reason: 'Gateway is already registered' }
        if (cur.length >= INSTANCE_LIMITS.MAX_CUSTOM) {
          return { ok: false, reason: `Up to ${INSTANCE_LIMITS.MAX_CUSTOM} custom gateways` }
        }
        set({ customPiped: [...cur, url] })
        return { ok: true }
      },
      removePiped: (url) => {
        set((s) => ({
          customPiped: s.customPiped.filter((u) => u !== url),
          pin: s.pin === url ? null : s.pin,
        }))
      },
      addAudius: (raw) => {
        const { url, reason } = validateInstanceUrl(raw)
        if (!url) return { ok: false, reason: REASON_KEY[reason ?? 'format'] ?? 'Invalid URL' }
        const cur = get().customAudius
        if (cur.includes(url)) return { ok: false, reason: 'Gateway is already registered' }
        if (cur.length >= INSTANCE_LIMITS.MAX_CUSTOM) {
          return { ok: false, reason: `Up to ${INSTANCE_LIMITS.MAX_CUSTOM} custom gateways` }
        }
        set({ customAudius: [...cur, url] })
        return { ok: true }
      },
      removeAudius: (url) => {
        set((s) => ({
          customAudius: s.customAudius.filter((u) => u !== url),
          pin: s.pin === url ? null : s.pin,
        }))
      },
      setPin: (url) => {
        const s = get()
        // only registered gateways can be pinned
        if (url && !s.customPiped.includes(url) && !s.customAudius.includes(url)) return
        set({ pin: url })
      },
      restore: (p) =>
        set((s) => {
          const piped = Array.isArray(p.customPiped)
            ? p.customPiped
                .filter((u): u is string => typeof u === 'string' && validateInstanceUrl(u).url !== null)
                .slice(0, INSTANCE_LIMITS.MAX_CUSTOM)
            : s.customPiped
          const audius = Array.isArray(p.customAudius)
            ? p.customAudius
                .filter((u): u is string => typeof u === 'string' && validateInstanceUrl(u).url !== null)
                .slice(0, INSTANCE_LIMITS.MAX_CUSTOM)
            : s.customAudius
          const pin =
            typeof p.pin === 'string' && (piped.includes(p.pin) || audius.includes(p.pin))
              ? p.pin
              : null
          return { customPiped: piped, customAudius: audius, pin }
        }),
    }),
    { name: 'dhun-instances' }
  )
)

/** All custom gateways (pinned first) — what `?inst=` transports. */
export function customInstancesParam(): string | null {
  const s = useInstances.getState()
  const list: CustomInstance[] = [
    ...s.customPiped.map((url): CustomInstance => ({ url, kind: 'piped' })),
    ...s.customAudius.map((url): CustomInstance => ({ url, kind: 'audius' })),
  ]
  const ordered = s.pin
    ? [
        ...list.filter((i) => i.url === s.pin),
        ...list.filter((i) => i.url !== s.pin),
      ]
    : list
  return encodeInstancesParam(ordered)
}

/** Append the ?inst= transport param to a same-origin API URL when set. */
export function withInstancesParam(url: string): string {
  const inst = customInstancesParam()
  if (!inst) return url
  return `${url}${url.includes('?') ? '&' : '?'}inst=${encodeURIComponent(inst)}`
}

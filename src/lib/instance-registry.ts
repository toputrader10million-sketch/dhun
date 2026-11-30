/* Q4.14 — Instance registry validation & transport.
 *
 * Pure helpers shared by the client (settings card, player engine) and the
 * server (routes that accept user-supplied gateway URLs). Everything that
 * crosses the trust boundary MUST re-validate here — a custom gateway is a
 * potential SSRF target, so the rules are strict:
 *
 *  - https:// only (self-hosters editing files can add more)
 *  - hostname must be a public DNS name (no IP literals, no localhost,
 *    no private/link-local ranges, no *.local)
 *  - length + count caps keep the cookie-free query param small
 */

const MAX_CUSTOM = 5
const MAX_URL_LEN = 200

const PRIVATE_HOST_RE =
  /^(localhost$|127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?|.*\.local$|.*\.internal$)/i

export interface ValidateResult {
  /** Normalized URL (no trailing slash) or null when invalid. */
  url: string | null
  reason?: 'format' | 'insecure' | 'private' | 'too-long'
}

export function validateInstanceUrl(raw: string): ValidateResult {
  const input = (raw ?? '').trim().replace(/\/+$/, '')
  if (!input) return { url: null, reason: 'format' }
  if (input.length > MAX_URL_LEN) return { url: null, reason: 'too-long' }
  let u: URL
  try {
    u = new URL(input)
  } catch {
    // tolerate "host.tld" without a scheme — assume https
    try {
      u = new URL(`https://${input}`)
    } catch {
      return { url: null, reason: 'format' }
    }
  }
  if (u.protocol !== 'https:') return { url: null, reason: 'insecure' }
  if (u.username || u.password || u.pathname.replace(/\/+$/, '') !== '' || u.search || u.hash) {
    return { url: null, reason: 'format' }
  }
  const h = u.hostname
  if (!h || !h.includes('.') || PRIVATE_HOST_RE.test(h) || /^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    return { url: null, reason: 'private' }
  }
  if (h.endsWith('.googlevideo.com') || h.includes('pipedproxy')) {
    // media/proxy hosts are not API gateways
    return { url: null, reason: 'format' }
  }
  return { url: u.toString().replace(/\/+$/, '') }
}

export type InstanceKind = 'piped' | 'audius'

export interface CustomInstance {
  url: string
  kind: InstanceKind
}

/** Base64url-encode a custom-instance list for ?inst= transport. */
export function encodeInstancesParam(list: CustomInstance[]): string | null {
  if (list.length === 0) return null
  try {
    const json = JSON.stringify(list.slice(0, MAX_CUSTOM).map((i) => ({ u: i.url, k: i.kind })))
    if (typeof btoa === 'function') {
      return btoa(unescape(encodeURIComponent(json)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')
    }
    return Buffer.from(json, 'utf-8').toString('base64url')
  } catch {
    return null
  }
}

/** Server-side decode + FULL re-validation of an ?inst= payload. */
export function decodeInstancesParam(raw: string | null): CustomInstance[] {
  if (!raw) return []
  try {
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/')
    const json =
      typeof atob === 'function'
        ? decodeURIComponent(escape(atob(b64)))
        : Buffer.from(b64, 'base64').toString('utf-8')
    const arr: unknown = JSON.parse(json)
    if (!Array.isArray(arr)) return []
    const out: CustomInstance[] = []
    for (const item of arr.slice(0, MAX_CUSTOM)) {
      // wire format: { u, k } — tolerate { url, kind } for forward-compat
      const rec = (typeof item === 'object' && item !== null ? item : {}) as {
        u?: unknown
        k?: unknown
        url?: unknown
        kind?: unknown
      }
      const kind: InstanceKind = rec.k === 'audius' || rec.kind === 'audius' ? 'audius' : 'piped'
      const rawUrl = typeof item === 'string' ? item : typeof rec.u === 'string' ? rec.u : typeof rec.url === 'string' ? rec.url : undefined
      if (typeof rawUrl !== 'string') continue
      const { url } = validateInstanceUrl(rawUrl)
      if (url && !out.some((o) => o.url === url)) out.push({ url, kind })
    }
    return out
  } catch {
    return []
  }
}

export const INSTANCE_LIMITS = { MAX_CUSTOM, MAX_URL_LEN }

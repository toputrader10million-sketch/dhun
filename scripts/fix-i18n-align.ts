/* Q4.16 — repair misaligned dictionary entries (re-translate specific keys,
 * patch i18n-hi.ts / i18n-bn.ts in place, then re-run detectors).
 * Run: bun run scripts/fix-i18n-align.ts
 */
import { readFileSync, writeFileSync } from 'node:fs'

const SUSPECTS_HI = [
  'Export everything',
  '{0} settings restored. Conflict rules applied: {1} favorites + {2} playlists kept from the cloud, {3} playlists merged.',
  "Send this device's queue to your other devices and continue listening exactly where you left off — same track, same position.",
  'Midnight Rose',
  'Speak it, type it, or ask — Explore understands all three.',
  'Make it yours',
  'Create a room, share the code, everyone hears the same queue',
]

const { default: ZAI } = await import('z-ai-web-dev-sdk')
const zai = await ZAI.create()
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function translateOne(key: string, lang: string): Promise<string | null> {
  const prompt = `Translate this UI string of a music app to natural, concise ${lang}. Keep brand names and placeholders like {0} {1} exactly as-is. Respond with ONLY a JSON object: {"translation":"..."}.

String: ${key.replace(/\\/g, '\\\\').replace(/\n/g, '\\n')}`
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const completion = await zai.chat.completions.create({
        messages: [{ role: 'user', content: prompt }],
        thinking: { type: 'disabled' },
      })
      const text = (completion.choices[0]?.message?.content ?? '').trim()
      const start = text.indexOf('{')
      const end = text.lastIndexOf('}')
      if (start < 0 || end <= start) throw new Error('no JSON')
      const parsed = JSON.parse(text.slice(start, end + 1)) as { translation?: string }
      if (typeof parsed.translation === 'string' && parsed.translation.trim()) {
        return parsed.translation.trim()
      }
      throw new Error('empty translation')
    } catch (e) {
      console.log(`"${key.slice(0, 30)}" attempt ${attempt + 1}: ${String(e).slice(0, 80)}`)
      await sleep(2000 * (attempt + 1))
    }
  }
  return null
}

function escapeJs(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')
}

function unescapeJs(s: string): string {
  return s.replace(/\\'/g, "'").replace(/\\\\/g, '\\')
}

async function repair(path: string, keys: string[], lang: string) {
  const src = readFileSync(path, 'utf-8')
  let out = src
  let fixed = 0
  for (const key of keys) {
    const value = await translateOne(key, lang)
    if (!value) {
      console.log(`SKIP (no translation): ${key.slice(0, 40)}`)
      continue
    }
    const keyPat = escapeJs(key)
    const re = new RegExp(`((?:^|\\n)  '${keyPat.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&')}': ')[^']*',`)
    if (re.test(out)) {
      out = out.replace(re, `$1${escapeJs(value)}',`)
      fixed++
      console.log(`fixed: ${key.slice(0, 40)} → ${value.slice(0, 40)}`)
    } else {
      console.log(`NOT FOUND: ${key.slice(0, 40)}`)
    }
    await sleep(800)
  }
  writeFileSync(path, out)
  console.log(`${path}: ${fixed}/${keys.length} repaired`)
}

await repair('src/lib/i18n-hi.ts', SUSPECTS_HI, 'Hindi (Devanagari)')
console.log('done')

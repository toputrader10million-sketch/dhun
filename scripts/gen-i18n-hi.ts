/* Q4.16 — i18n sweep generator.
 *
 * 1. Builds the key universe: every key in i18n-bn.ts ∪ every t('…') literal in src.
 * 2. Keys missing from i18n-bn.ts → translated to Bangla, appended to i18n-bn.ts.
 * 3. Keys missing from i18n-hi.ts → full Hindi dictionary regenerated (all keys).
 *
 * Run: bun run scripts/gen-i18n-hi.ts
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

function parseDictKeys(src: string): string[] {
  const keys: string[] = []
  const keyRe = /(?:^|\n)  '((?:[^'\\]|\\.)*)':/g
  let m: RegExpExecArray | null
  while ((m = keyRe.exec(src)) !== null) {
    keys.push(m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\'))
  }
  return keys
}

const bnSrc = readFileSync('src/lib/i18n-bn.ts', 'utf-8')
const bnKeys = [...new Set(parseDictKeys(bnSrc))]
console.log(`bn dictionary keys: ${bnKeys.length}`)

// In-script extraction (execSync escaping broke on nested quotes).
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

function listFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) out.push(...listFiles(p))
    else if (/\.(tsx?|ts)$/.test(name)) out.push(p)
  }
  return out
}

function unescape(s: string): string {
  return s.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\\\/g, '\\')
}

const tKeys: string[] = []
for (const file of listFiles('src')) {
  const content = readFileSync(file, 'utf-8')
  const singles = content.matchAll(/[^a-zA-Z]t\(\s*'((?:[^'\\]|\\.)+)'\s*[,)]/g)
  for (const m of singles) tKeys.push(unescape(m[1]))
  const doubles = content.matchAll(/[^a-zA-Z]t\(\s*"((?:[^"\\]|\\.)+)"\s*[,)]/g)
  for (const m of doubles) tKeys.push(unescape(m[1]))
}
// String literals from the two fully-new Q4 surfaces (tour steps + registry card)
for (const file of ['src/components/onboarding-tour.tsx', 'src/components/settings/instance-registry-card.tsx']) {
  try {
    const content = readFileSync(file, 'utf-8')
    const literals = content.matchAll(/'([^'\\\n]{3,})'/g)
    for (const m of literals) {
      const v = unescape(m[1])
      if (v.includes(' ')) tKeys.push(v)
    }
  } catch {
    /* ignore */
  }
}
// Store-side reason strings surfaced through t(res.reason)
tKeys.push(
  'Not a bare API gateway URL (https://host — no paths or credentials)',
  'Only https:// gateways are accepted',
  'Private, local and IP-address gateways are not allowed',
  'URL is too long',
  'Gateway is already registered',
  'Up to 5 custom gateways',
)

const universe = [...new Set([...bnKeys, ...tKeys])]
console.log(`t() literals found: ${tKeys.length}; universe: ${universe.length}`)

const missingInBn = universe.filter((k) => !bnKeys.includes(k))
console.log(`missing from bn: ${missingInBn.length}`)

const { default: ZAI } = await import('z-ai-web-dev-sdk')
const zai = await ZAI.create()

const BATCH = 40
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function translateBatch(batch: string[], lang: string, extra: string): Promise<Record<string, string>> {
  const lines = batch
    .map((k, idx) => `${idx}: ${k.replace(/\\/g, '\\\\').replace(/\n/g, '\\n')}`)
    .join('\n')
  const prompt = `Translate UI strings of a music streaming app to natural, concise ${lang} (${extra}). Keep brand names (Dhun, YouTube, Audius, Jamendo, Copilot, Piped, LRCLIB, Turso, kbps) and emoji as-is. Keep placeholders like {0} {1} exactly. Button labels stay 1-2 words. The word "Dhun" stays "Dhun" (or ধুন/धुन where natural). Short strings (labels) should stay short; longer sentences translate fully — do NOT leave English fragments inside a sentence. Respond with ONLY a JSON object mapping each index number to the translation: {"0":"...","1":"..."}.

Strings:
${lines}`
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const completion = await zai.chat.completions.create({
        messages: [{ role: 'user', content: prompt }],
        thinking: { type: 'disabled' },
      })
      const text = (completion.choices[0]?.message?.content ?? '').trim()
      const start = text.indexOf('{')
      const end = text.lastIndexOf('}')
      if (start < 0 || end <= start) throw new Error('no JSON object in reply')
      return JSON.parse(text.slice(start, end + 1)) as Record<string, string>
    } catch (e) {
      console.log(`attempt ${attempt + 1} failed: ${String(e).slice(0, 100)}`)
      await sleep(2500 * (attempt + 1))
    }
  }
  return {}
}

async function sweep(missing: string[], lang: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (let i = 0; i < missing.length; i += BATCH) {
    const batch = missing.slice(i, i + BATCH)
    const parsed = await translateBatch(batch, lang, lang === 'Bangla' ? 'বাংলা' : 'हिन्दी देवनागरी')
    batch.forEach((k, idx) => {
      const v = parsed?.[String(idx)]
      if (typeof v === 'string' && v.trim()) out[k] = v.trim()
    })
    console.log(`${lang} batch ${i / BATCH}: ${batch.length} keys → ${Object.keys(parsed ?? {}).length}`)
    await sleep(1200)
  }
  return out
}

function escapeJs(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')
}

// ---------- 1) Bangla additions ----------
if (missingInBn.length > 0) {
  const bnNew = await sweep(missingInBn, 'Bangla')
  const block = Object.entries(bnNew)
    .map(([k, v]) => `  '${escapeJs(k)}': '${escapeJs(v)}',`)
    .join('\n')
  const appended = bnSrc.replace(
    /\n}\n?$/,
    `\n\n  // ---------- Q4 additions (Q4.14-18 sweep) ----------\n${block}\n}\n`
  )
  writeFileSync('src/lib/i18n-bn.ts', appended)
  console.log(`bn: appended ${Object.keys(bnNew).length} entries`)
} else {
  console.log('bn: nothing missing')
}

// ---------- 2) Hindi resume: keep what exists, translate only the gaps ----------
const bnSrc2 = readFileSync('src/lib/i18n-bn.ts', 'utf-8')
const bnKeys2 = [...new Set(parseDictKeys(bnSrc2))]
const universe2 = [...new Set([...bnKeys2, ...tKeys])]

// Existing hi translations from the partial run
const hiPath = 'src/lib/i18n-hi.ts'
const hiSrc = readFileSync(hiPath, 'utf-8')
const hiExisting: Record<string, string> = {}
for (const m of hiSrc.matchAll(/(?:^|\n)  '((?:[^'\\]|\\.)*)': '((?:[^'\\]|\\.)*)',/g)) {
  hiExisting[unescape(m[1])] = unescape(m[2])
}
const hiTodo = universe2.filter((k) => !hiExisting[k])
console.log(`Hindi: ${Object.keys(hiExisting).length} existing, ${hiTodo.length} to translate`)
const hiNew = hiTodo.length > 0 ? await sweep(hiTodo, 'Hindi') : {}
const hi = { ...hiExisting, ...hiNew }

const entries = universe2
  .map((k) => (hi[k] ? `  '${escapeJs(k)}': '${escapeJs(hi[k])}',` : `  // UNTRANSLATED: '${escapeJs(k)}',`))
  .join('\n')

writeFileSync(
  hiPath,
  `/* Dhun — हिन्दी dictionary (Q4.16).
 * Keyed by the exact English source string. Missing keys fall back to English
 * (src/lib/i18n.ts). Placeholders {0} {1} are positional. Generated with the
 * LLM SDK (scripts/gen-i18n-hi.ts) — a first pass; corrections welcome.
 */
export const HI: Record<string, string> = {
${entries}
}
`
)
const translated = universe2.filter((k) => hi[k]).length
console.log(`\nHindi: ${translated}/${universe2.length} keys (${universe2.length - translated} fall back to English)`)

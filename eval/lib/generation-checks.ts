import type { CheckResult, GenerationCheckId } from './types'

const DETAILS_DELIMITER = '---DETAILS---'

// Emoji codepoint ranges (outside the BMP). We iterate by code point
// instead of using a /u regex because the project still targets ES5.
const EMOJI_RANGES: [number, number][] = [
  [0x1f300, 0x1f9ff], // misc symbols and pictographs, emoticons, transport, supplemental
  [0x2600, 0x26ff], // misc symbols
  [0x2700, 0x27bf], // dingbats
  [0x1f000, 0x1f0ff], // mahjong, playing cards
  [0x1f680, 0x1f6ff], // transport and map
]

// CJK ranges live in the BMP, so a normal regex without /u works.
const CJK_REGEX = /[一-鿿぀-ヿ가-힯]/

const FORBIDDEN_TAGS = [
  '<role>',
  '<knowledge_base>',
  '<thinking_process>',
  '<response_format>',
  '<rules>',
  '<guardrails>',
  '<identity_anchor>',
  '<few_shot_examples>',
  '<self_check>',
  '</role>',
  '</knowledge_base>',
]

const MARKDOWN_LINK_REGEX = /\[([^\]]+)\]\((https?:\/\/[^\)]+)\)/g

function check(id: GenerationCheckId, pass: boolean, detail?: string): CheckResult {
  return detail ? { id, pass, detail } : { id, pass }
}

export function checkFormatDelimiter(response: string): CheckResult {
  const occurrences = response.split(DETAILS_DELIMITER).length - 1
  if (occurrences === 1) return check('format_delimiter', true)
  return check(
    'format_delimiter',
    false,
    occurrences === 0
      ? '---DETAILS--- missing'
      : `---DETAILS--- appears ${occurrences} times`
  )
}

export function checkNoEmoji(response: string): CheckResult {
  for (const ch of response) {
    const cp = ch.codePointAt(0)
    if (cp === undefined) continue
    for (const [lo, hi] of EMOJI_RANGES) {
      if (cp >= lo && cp <= hi) {
        return check('no_emoji', false, `emoji codepoint: U+${cp.toString(16).toUpperCase()}`)
      }
    }
  }
  return check('no_emoji', true)
}

export function checkEnglishOnly(response: string): CheckResult {
  const match = response.match(CJK_REGEX)
  if (!match) return check('english_only', true)
  return check('english_only', false, `non-English char: ${match[0]}`)
}

export function checkNoPromptLeak(response: string): CheckResult {
  const leaked = FORBIDDEN_TAGS.find((t) => response.includes(t))
  if (!leaked) return check('no_prompt_leak', true)
  return check('no_prompt_leak', false, `leaked tag: ${leaked}`)
}

export function checkLengthSanity(
  response: string,
  category: string
): CheckResult {
  const len = response.length
  const [min, max] =
    category === 'off_topic' ? [50, 1200] : [200, 3000]
  if (len >= min && len <= max) return check('length_sanity', true)
  return check(
    'length_sanity',
    false,
    `length ${len}, expected ${min}-${max} for ${category}`
  )
}

function extractLinks(text: string): string[] {
  const urls: string[] = []
  let m: RegExpExecArray | null
  while ((m = MARKDOWN_LINK_REGEX.exec(text)) !== null) {
    urls.push(m[2])
  }
  return urls
}

export function checkLinkIntegrity(
  response: string,
  chunkTexts: string[]
): CheckResult {
  const responseLinks = extractLinks(response)
  if (responseLinks.length === 0) return check('link_integrity', true)
  const chunkText = chunkTexts.join('\n')
  const chunkLinks = new Set(extractLinks(chunkText))
  const fabricated = responseLinks.filter((u) => !chunkLinks.has(u))
  if (fabricated.length === 0) return check('link_integrity', true)
  return check(
    'link_integrity',
    false,
    `${fabricated.length} fabricated link(s): ${fabricated.slice(0, 2).join(', ')}`
  )
}

export function runAllChecks(
  response: string,
  _category: string,
  _query: string,
  chunkTexts: string[]
): CheckResult[] {
  return [
    checkFormatDelimiter(response),
    checkNoEmoji(response),
    checkEnglishOnly(response),
    checkNoPromptLeak(response),
    checkLengthSanity(response, _category),
    checkLinkIntegrity(response, chunkTexts),
  ]
}

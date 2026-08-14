/**
 * Bilingual tokenizer for Chinese/English mixed text.
 *
 * English: lowercase → split on non-alphanumeric → stopword filter → simple suffix stemmer
 * Chinese: character-level unigram (CJK Unified Ideographs U+4E00–U+9FFF)
 * Mixed:   scan char-by-char, dispatch to the appropriate pipeline
 */

export interface Token {
  term: string
  position: number
}

export const STOPWORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
  'should', 'may', 'might', 'shall', 'can', 'to', 'of', 'in', 'for',
  'on', 'with', 'at', 'by', 'from', 'as', 'into', 'through', 'during',
  'before', 'after', 'about', 'between', 'but', 'and', 'or', 'not',
  'no', 'nor', 'so', 'if', 'than', 'that', 'this', 'it', 'its',
  'i', 'me', 'my', 'we', 'our', 'you', 'your', 'he', 'she', 'they',
  'them', 'their', 'what', 'which', 'who', 'how', 'when', 'where',
  'there', 'here', 'all', 'each', 'every', 'both', 'few', 'more',
  'most', 'other', 'some', 'such', 'only', 'own', 'same', 'then',
  'too', 'very', 's', 't', 'just', 'don', 'now',
])

/**
 * Simple suffix stemmer for English.
 * Deliberately simplified vs. Porter — handles the most common suffixes
 * found in career-development text. Rules applied first-match-wins.
 */
export function simpleStem(word: string): string {
  if (word.length <= 3) return word
  if (/\d/.test(word)) return word // skip words with digits (e.g. rise2gether)
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'i'
  if (word.endsWith('ing') && word.length > 5) return word.slice(0, -3)
  if (word.endsWith('tion') && word.length > 5) return word.slice(0, -4)
  if (word.endsWith('ment') && word.length > 5) return word.slice(0, -4)
  if (word.endsWith('ness') && word.length > 5) return word.slice(0, -4)
  if (word.endsWith('able') && word.length > 5) return word.slice(0, -4)
  if (word.endsWith('ed') && word.length > 4) return word.slice(0, -2)
  if (word.endsWith('ly') && word.length > 4) return word.slice(0, -2)
  if (word.endsWith('er') && word.length > 4) return word.slice(0, -2)
  if (word.endsWith('es') && word.length > 4) return word.slice(0, -2)
  if (word.endsWith('s') && word.length > 4) return word.slice(0, -1)
  return word
}

function isCJK(code: number): boolean {
  return (code >= 0x4E00 && code <= 0x9FFF) || (code >= 0x3400 && code <= 0x4DBF)
}

function isAlphanumeric(code: number): boolean {
  return (
    (code >= 0x30 && code <= 0x39) || // 0-9
    (code >= 0x41 && code <= 0x5A) || // A-Z
    (code >= 0x61 && code <= 0x7A)    // a-z
  )
}

/**
 * Tokenize mixed Chinese/English text into normalized terms with positions.
 * Markdown syntax is stripped before tokenization.
 */
export function tokenize(text: string): Token[] {
  // Strip markdown syntax
  const cleaned = text
    .replace(/^#{1,6}\s+/gm, '')   // headings
    .replace(/\*\*|__/g, '')        // bold
    .replace(/\*|_/g, '')           // italic
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links → keep text
    .replace(/`[^`]*`/g, '')        // inline code
    .toLowerCase()

  const tokens: Token[] = []
  let position = 0
  let latinBuf = ''

  const flushLatin = () => {
    if (latinBuf.length === 0) return
    const stemmed = simpleStem(latinBuf)
    if (!STOPWORDS.has(stemmed) && stemmed.length > 1) {
      tokens.push({ term: stemmed, position })
      position++
    }
    latinBuf = ''
  }

  for (let i = 0; i < cleaned.length; i++) {
    const code = cleaned.charCodeAt(i)

    if (isCJK(code)) {
      flushLatin()
      tokens.push({ term: cleaned[i], position })
      position++
    } else if (isAlphanumeric(code)) {
      latinBuf += cleaned[i]
    } else {
      // separator (space, punctuation, etc.)
      flushLatin()
    }
  }
  flushLatin() // flush any remaining buffer

  return tokens
}

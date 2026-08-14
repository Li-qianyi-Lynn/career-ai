/**
 * Hand-written BM25 with a real inverted index.
 *
 * Data structures:
 *   dictionary  — Map<term, PostingList>  (posting lists sorted by docId)
 *   docLengths  — per-document token count (for length normalization)
 *   avgDocLength — corpus average
 *
 * BM25 parameters:
 *   k1 = 1.2   — term-frequency saturation
 *   b  = 0.75  — document-length normalization
 *
 * Scoring formula (per query term t in document d):
 *   IDF(t) = log((N - df + 0.5) / (df + 0.5) + 1)
 *   score(t,d) = IDF(t) * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / avgdl))
 */

import { tokenize } from './tokenizer'

// ── Data structures ──────────────────────────────────────────────────

export interface Posting {
  docId: number
  termFreq: number
  positions: number[] // token positions — enables phrase query extension
}

export type PostingList = Posting[]

export interface InvertedIndex {
  /** term → posting list, sorted by docId */
  dictionary: Map<string, PostingList>
  /** token count per document */
  docLengths: number[]
  /** average document length across corpus */
  avgDocLength: number
  /** total number of documents */
  numDocs: number
}

/** JSON-friendly form (Map → Record) */
export interface SerializedIndex {
  dictionary: Record<string, PostingList>
  docLengths: number[]
  avgDocLength: number
  numDocs: number
}

// ── Index construction ───────────────────────────────────────────────

/**
 * Build an inverted index from document texts.
 *
 * Documents are iterated in id order, so posting lists are naturally
 * sorted by docId — the prerequisite for skip-list optimizations in
 * large-scale systems.
 */
export function buildInvertedIndex(
  docs: { id: number; text: string }[]
): InvertedIndex {
  const dictionary = new Map<string, PostingList>()
  const docLengths: number[] = new Array(docs.length)
  let totalLength = 0

  for (const doc of docs) {
    const tokens = tokenize(doc.text)
    docLengths[doc.id] = tokens.length
    totalLength += tokens.length

    for (const token of tokens) {
      let postingList = dictionary.get(token.term)
      if (!postingList) {
        postingList = []
        dictionary.set(token.term, postingList)
      }

      const lastPosting = postingList[postingList.length - 1]
      if (lastPosting && lastPosting.docId === doc.id) {
        // Same document — increment term frequency, record position
        lastPosting.termFreq++
        lastPosting.positions.push(token.position)
      } else {
        // New document in the posting list
        postingList.push({
          docId: doc.id,
          termFreq: 1,
          positions: [token.position],
        })
      }
    }
  }

  return {
    dictionary,
    docLengths,
    avgDocLength: docs.length > 0 ? totalLength / docs.length : 0,
    numDocs: docs.length,
  }
}

// ── BM25 search ──────────────────────────────────────────────────────

export function bm25Search(
  query: string,
  index: InvertedIndex,
  options?: { topK?: number; k1?: number; b?: number }
): { docId: number; score: number }[] {
  const { topK = 6, k1 = 1.2, b = 0.75 } = options ?? {}
  const { dictionary, docLengths, avgDocLength, numDocs } = index

  // Tokenize query and deduplicate
  const queryTokens = tokenize(query)
  const uniqueTerms = Array.from(new Set(queryTokens.map((t) => t.term)))

  // Accumulate BM25 scores per document
  const scores = new Map<number, number>()

  for (const term of uniqueTerms) {
    const postingList = dictionary.get(term)
    if (!postingList) continue // term not in corpus

    const df = postingList.length
    const idf = Math.log((numDocs - df + 0.5) / (df + 0.5) + 1)

    for (const posting of postingList) {
      const tf = posting.termFreq
      const dl = docLengths[posting.docId]
      const tfNorm =
        (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / avgDocLength))
      const termScore = idf * tfNorm

      scores.set(
        posting.docId,
        (scores.get(posting.docId) ?? 0) + termScore
      )
    }
  }

  // Sort by score descending, return top-k
  return Array.from(scores.entries())
    .map(([docId, score]) => ({ docId, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
}

// ── Serialization ────────────────────────────────────────────────────

export function serializeIndex(index: InvertedIndex): SerializedIndex {
  const dictionary: Record<string, PostingList> = {}
  Array.from(index.dictionary.entries()).forEach(([term, postingList]) => {
    dictionary[term] = postingList
  })
  return {
    dictionary,
    docLengths: index.docLengths,
    avgDocLength: index.avgDocLength,
    numDocs: index.numDocs,
  }
}

export function deserializeIndex(data: SerializedIndex): InvertedIndex {
  const dictionary = new Map<string, PostingList>()
  for (const [term, postingList] of Object.entries(data.dictionary)) {
    dictionary.set(term, postingList)
  }
  return {
    dictionary,
    docLengths: data.docLengths,
    avgDocLength: data.avgDocLength,
    numDocs: data.numDocs,
  }
}

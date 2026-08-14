import Anthropic from '@anthropic-ai/sdk'
import fs from 'fs'
import OpenAI from 'openai'
import path from 'path'
import {
  bm25Search,
  deserializeIndex,
  type InvertedIndex,
  type SerializedIndex,
} from './bm25'

export type DocChunk = {
  id: string
  file: string
  text: string
  embedding?: number[]
  score?: number
}

const EMBEDDINGS_PATH = path.join(process.cwd(), 'knowledge-base', 'embeddings.json')
const BM25_INDEX_PATH = path.join(process.cwd(), 'knowledge-base', 'bm25-index.json')
const KNOWLEDGE_BASE_DIR = path.join(process.cwd(), 'knowledge-base')

/** Module-level cache: avoids re-reading 4.5MB JSON on every retrieve() call */
let _embeddingsCache: DocChunk[] | null = null
let _bm25IndexCache: InvertedIndex | null = null

/** Split markdown by sections (## or ###) into chunks, with source file name */
export function chunkMarkdown(content: string, filename: string): { file: string; text: string }[] {
  const chunks: { file: string; text: string }[] = []
  const sections = content.split(/(?=^#{2,3}\s)/m).filter(Boolean)

  for (const section of sections) {
    const trimmed = section.trim()
    if (trimmed.length < 20) continue
    chunks.push({ file: filename, text: trimmed })
  }

  if (chunks.length === 0 && content.trim().length >= 20) {
    chunks.push({ file: filename, text: content.trim() })
  }
  return chunks
}

/** Load all .md files from knowledge-base and return chunked items */
export function loadAndChunkKnowledgeBase(): { file: string; text: string }[] {
  const allChunks: { file: string; text: string }[] = []
  const files = fs.readdirSync(KNOWLEDGE_BASE_DIR)

  for (const file of files) {
    if (!file.endsWith('.md') || file === 'embeddings.json') continue
    const filePath = path.join(KNOWLEDGE_BASE_DIR, file)
    const content = fs.readFileSync(filePath, 'utf-8')
    const chunks = chunkMarkdown(content, file)
    allChunks.push(...chunks)
  }
  return allChunks
}

/** Load pre-computed embeddings from disk (cached after first read) */
export function loadEmbeddings(): DocChunk[] {
  if (_embeddingsCache !== null) return _embeddingsCache
  try {
    const raw = fs.readFileSync(EMBEDDINGS_PATH, 'utf-8')
    const data = JSON.parse(raw) as DocChunk[]
    if (!Array.isArray(data) || data.some((d) => !d.embedding)) return []
    _embeddingsCache = data
    return _embeddingsCache
  } catch {
    return []
  }
}

/** Clear the embeddings cache (for use after regeneration) */
export function clearEmbeddingsCache(): void {
  _embeddingsCache = null
}

/** Load BM25 inverted index from disk (cached after first read) */
export function loadBm25Index(): InvertedIndex | null {
  if (_bm25IndexCache !== null) return _bm25IndexCache
  try {
    const raw = fs.readFileSync(BM25_INDEX_PATH, 'utf-8')
    const data = JSON.parse(raw) as SerializedIndex
    _bm25IndexCache = deserializeIndex(data)
    return _bm25IndexCache
  } catch {
    return null
  }
}

/**
 * Reciprocal Rank Fusion: merge two ranked result lists.
 * score = vectorWeight * 1/(k + rank_vec) + bm25Weight * 1/(k + rank_bm25)
 *
 * k=60 is standard (Cormack et al., 2009). bm25Weight < 1.0 treats BM25
 * as a boost signal rather than an equal partner — appropriate when the
 * keyword retriever is noisier than the semantic retriever.
 */
function rrfFuse(
  vectorResults: { docId: number; score: number }[],
  bm25Results: { docId: number; score: number }[],
  k: number = 60,
  vectorWeight: number = 1.0,
  bm25Weight: number = 0.15
): { docId: number; score: number }[] {
  const scores = new Map<number, number>()

  vectorResults.forEach((r, i) => {
    const rank = i + 1
    scores.set(r.docId, (scores.get(r.docId) ?? 0) + vectorWeight / (k + rank))
  })

  bm25Results.forEach((r, i) => {
    const rank = i + 1
    scores.set(r.docId, (scores.get(r.docId) ?? 0) + bm25Weight / (k + rank))
  })

  return Array.from(scores.entries())
    .map(([docId, score]) => ({ docId, score }))
    .sort((a, b) => b.score - a.score)
}

/** Cosine similarity between two vectors */
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  return denom === 0 ? 0 : dot / denom
}

/** Get embedding for a single text using OpenAI */
export async function embedText(text: string, openai: OpenAI): Promise<number[]> {
  const res = await openai.embeddings.create({
    model: 'text-embedding-3-small',
    input: text.slice(0, 8000),
  })
  return res.data[0].embedding
}

/** Get embeddings for multiple texts in a single API call (batch) */
export async function embedTexts(texts: string[], openai: OpenAI): Promise<number[][]> {
  const res = await openai.embeddings.create({
    model: 'text-embedding-3-small',
    input: texts.map((t) => t.slice(0, 8000)),
  })
  return res.data
    .sort((a, b) => a.index - b.index)
    .map((d) => d.embedding)
}

/** Rewrite a user query into an explicit search query using Claude Haiku */
async function rewriteQuery(
  query: string,
  anthropic: Anthropic
): Promise<string> {
  const response = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 60,
    messages: [
      {
        role: 'user',
        content: `Rewrite this user question into a single clear search query for a career development knowledge base. Replace colloquial language with standard terms. Output ONLY one short query (under 20 words), nothing else.

User question: "${query}"`,
      },
    ],
  })
  const block = response.content[0]
  if (block.type === 'text') return block.text.trim()
  return query
}

/** Retrieve top-k most relevant chunks via hybrid search (vector + BM25 → RRF fusion) */
export async function retrieve(
  query: string,
  options: { topK?: number; openai: OpenAI; anthropic?: Anthropic }
): Promise<DocChunk[]> {
  const t0 = performance.now()
  const { topK = 6, openai, anthropic } = options
  const chunks = loadEmbeddings()
  const tLoad = performance.now()
  if (chunks.length === 0) return []

  // --- Query understanding: rewrite colloquial queries ---
  let searchQuery = query
  if (anthropic) {
    try {
      searchQuery = await rewriteQuery(query, anthropic)
      console.log(JSON.stringify({
        event: 'query_rewrite',
        original: query,
        rewritten: searchQuery,
      }))
    } catch (err) {
      console.warn('Query rewrite failed, using original:', (err as Error).message)
    }
  }

  const queryEmbedding = await embedText(searchQuery, openai)
  const tEmbed = performance.now()

  // --- Vector path ---
  const vectorScored = chunks.map((chunk, idx) => ({
    docId: idx,
    score: cosineSimilarity(chunk.embedding!, queryEmbedding),
  }))
  vectorScored.sort((a, b) => b.score - a.score)
  const vectorTopN = vectorScored.slice(0, topK * 2)

  // --- BM25 path ---
  const bm25Index = loadBm25Index()
  const tRank = performance.now()

  if (!bm25Index) {
    // No BM25 index: fall back to vector-only (backward compatible)
    console.log(JSON.stringify({
      event: 'retrieve_timing',
      mode: 'vector_only',
      loadMs: Math.round(tLoad - t0),
      embedMs: Math.round(tEmbed - tLoad),
      rankMs: Math.round(tRank - tEmbed),
      totalMs: Math.round(tRank - t0),
    }))
    return vectorScored
      .slice(0, topK)
      .map((x) => ({ ...chunks[x.docId], score: x.score }))
  }

  const bm25TopN = bm25Search(searchQuery, bm25Index, { topK: topK * 2 })

  // --- RRF fusion ---
  const fused = rrfFuse(vectorTopN, bm25TopN)
  const tFuse = performance.now()

  console.log(JSON.stringify({
    event: 'retrieve_timing',
    mode: 'hybrid_rrf',
    loadMs: Math.round(tLoad - t0),
    embedMs: Math.round(tEmbed - tLoad),
    rankMs: Math.round(tFuse - tEmbed),
    totalMs: Math.round(tFuse - t0),
  }))

  return fused
    .slice(0, topK)
    .map((x) => ({ ...chunks[x.docId], score: x.score }))
}

/** Build context string from retrieved chunks for the system prompt */
export function buildContextFromChunks(chunks: DocChunk[]): string {
  const byFile = new Map<string, string[]>()
  for (const c of chunks) {
    if (!byFile.has(c.file)) byFile.set(c.file, [])
    byFile.get(c.file)!.push(c.text)
  }
  const parts: string[] = []
  for (const [file, texts] of Array.from(byFile.entries())) {
    parts.push(`\n\n## ${file}\n${texts.join('\n\n')}`)
  }
  return parts.join('')
}

/** Fallback: full knowledge base as before (when RAG not configured) */
export function loadFullKnowledgeBase(): string {
  let knowledgeContent = ''
  try {
    const files = fs.readdirSync(KNOWLEDGE_BASE_DIR)
    for (const file of files) {
      if (file.endsWith('.md')) {
        const filePath = path.join(KNOWLEDGE_BASE_DIR, file)
        const content = fs.readFileSync(filePath, 'utf-8')
        knowledgeContent += `\n\n## ${file}\n${content}`
      }
    }
  } catch (error) {
    console.error('Error loading knowledge base:', error)
  }
  return knowledgeContent
}

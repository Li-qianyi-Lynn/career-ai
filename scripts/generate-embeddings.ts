/**
 * Generate embeddings for knowledge-base markdown files and save to knowledge-base/embeddings.json
 * Run: npm run generate-embeddings
 * Requires OPENAI_API_KEY in .env.local or environment.
 */

import { config } from 'dotenv'
import fs from 'fs'
import path from 'path'

// Load .env.local from project root (npm run sets cwd to root)
config({ path: path.join(process.cwd(), '.env.local') })

import OpenAI from 'openai'
import {
  embedTexts,
  loadAndChunkKnowledgeBase,
  type DocChunk,
} from '../lib/rag'
import { buildInvertedIndex, serializeIndex } from '../lib/bm25'

const EMBEDDINGS_PATH = path.join(process.cwd(), 'knowledge-base', 'embeddings.json')
const BM25_INDEX_PATH = path.join(process.cwd(), 'knowledge-base', 'bm25-index.json')

const BATCH_SIZE = 20
const CONCURRENCY = 3

async function main() {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    console.error('Missing OPENAI_API_KEY. Set it in .env.local or environment.')
    process.exit(1)
  }

  const openai = new OpenAI({ apiKey })
  const chunks = loadAndChunkKnowledgeBase()
  console.log(`Chunked ${chunks.length} sections from knowledge-base.`)

  // Split chunks into batches with their global offsets
  const batches: { offset: number; items: typeof chunks }[] = []
  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    batches.push({ offset: i, items: chunks.slice(i, i + BATCH_SIZE) })
  }
  console.log(`Processing ${batches.length} batches (size=${BATCH_SIZE}, concurrency=${CONCURRENCY})`)

  const startTime = Date.now()
  const docChunks: DocChunk[] = new Array(chunks.length)

  // Process batches with limited concurrency
  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    const concurrentBatches = batches.slice(i, i + CONCURRENCY)
    await Promise.all(
      concurrentBatches.map(async (batch) => {
        const texts = batch.items.map((c) => c.text)
        const embeddings = await embedTexts(texts, openai)
        for (let j = 0; j < batch.items.length; j++) {
          const globalIdx = batch.offset + j
          const { file, text } = batch.items[j]
          docChunks[globalIdx] = {
            id: `${file}-${globalIdx}`,
            file,
            text,
            embedding: embeddings[j],
          }
        }
        console.log(`  Batch ${Math.floor(batch.offset / BATCH_SIZE) + 1}/${batches.length} done (${batch.items.length} chunks)`)
      })
    )
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1)
  fs.writeFileSync(EMBEDDINGS_PATH, JSON.stringify(docChunks, null, 0), 'utf-8')
  console.log(`Wrote ${docChunks.length} embeddings to knowledge-base/embeddings.json`)
  console.log(`Embedding time: ${elapsed}s`)

  // Build BM25 inverted index
  console.log('\nBuilding BM25 inverted index...')
  const indexDocs = docChunks.map((chunk, i) => ({ id: i, text: chunk.text }))
  const invertedIndex = buildInvertedIndex(indexDocs)
  const serialized = serializeIndex(invertedIndex)
  fs.writeFileSync(BM25_INDEX_PATH, JSON.stringify(serialized, null, 0), 'utf-8')
  console.log(
    `Wrote BM25 index: ${Object.keys(serialized.dictionary).length} terms, ` +
    `${serialized.numDocs} docs → ${BM25_INDEX_PATH}`
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

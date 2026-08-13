/**
 * Layer 1 Retrieval Evaluation Harness
 *
 * Reads eval/golden-set.json, runs retrieve() against each test case,
 * computes file-level metrics, and writes results to eval/last-run.json.
 *
 * Usage:
 *   npm run eval:retrieval        # ~30s, ~$0.01 (only OpenAI embeddings)
 */

import { config } from 'dotenv'
import fs from 'fs'
import path from 'path'

config({ path: path.join(process.cwd(), '.env.local') })

import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import { loadBm25Index, loadEmbeddings, retrieve } from '../lib/rag'
import {
  computeFileMetrics,
  computeOffTopicMetrics,
  mean,
  round4,
} from './lib/metrics'
import type {
  CategoryAggregate,
  PerQueryResult,
  RunOutput,
  TestCase,
} from './lib/types'

const GOLDEN_PATH = path.join(process.cwd(), 'eval', 'golden-set.json')
const OUTPUT_PATH = path.join(process.cwd(), 'eval', 'last-run.json')

async function main(): Promise<void> {
  const golden: TestCase[] = JSON.parse(
    fs.readFileSync(GOLDEN_PATH, 'utf-8')
  )

  const embeddings = loadEmbeddings()
  if (embeddings.length === 0) {
    console.error(
      'No embeddings found. Run `npm run generate-embeddings` first.'
    )
    process.exit(1)
  }

  const bm25Index = loadBm25Index()
  const retrievalMode: 'hybrid_rrf' | 'vector_only' = bm25Index
    ? 'hybrid_rrf'
    : 'vector_only'
  if (bm25Index) {
    console.log(
      `BM25 index loaded: ${bm25Index.numDocs} docs, ${bm25Index.dictionary.size} terms`
    )
  } else {
    console.log('No BM25 index found — running vector-only mode')
  }

  const openaiKey = process.env.OPENAI_API_KEY
  if (!openaiKey) {
    console.error('OPENAI_API_KEY required. Add it to .env.local.')
    process.exit(1)
  }
  const openai = new OpenAI({ apiKey: openaiKey })

  const anthropicKey = process.env.ANTHROPIC_API_KEY
  const anthropic = anthropicKey
    ? new Anthropic({ apiKey: anthropicKey })
    : undefined
  if (anthropic) {
    console.log('Query rewriting enabled (Anthropic key found)')
  } else {
    console.log('No ANTHROPIC_API_KEY — running without query rewriting')
  }

  console.log(`\nRunning ${golden.length} test cases...\n`)

  const results: PerQueryResult[] = []

  for (const tc of golden) {
    const t0 = performance.now()
    const chunks = await retrieve(tc.query, { topK: 6, openai, anthropic })
    const latencyMs = Math.round(performance.now() - t0)
    const retrievedRecords = chunks.map((c) => ({
      id: c.id,
      file: c.file,
      score: round4(c.score ?? 0),
    }))

    const result: PerQueryResult = {
      id: tc.id,
      category: tc.category,
      query: tc.query,
      expected_files: tc.expected_files,
      retrieved: retrievedRecords,
      latencyMs,
    }

    if (tc.expected_files.length > 0) {
      const m = computeFileMetrics(retrievedRecords, tc.expected_files)
      result.file_metrics = {
        hit_rate: m.hit_rate,
        precision: round4(m.precision),
        recall: round4(m.recall),
        mrr: round4(m.mrr),
      }
    } else {
      result.off_topic_metrics = computeOffTopicMetrics(retrievedRecords)
    }

    results.push(result)
    const hitMark =
      tc.expected_files.length > 0
        ? result.file_metrics!.hit_rate === 1
          ? 'OK '
          : 'NO '
        : result.off_topic_metrics!.pass
        ? 'OK '
        : 'NO '
    console.log(
      `  ${hitMark}${tc.id}  ${tc.category.padEnd(16)} ${tc.query.slice(0, 56)}`
    )
  }

  const aggregate = aggregateResults(results)

  // Compute p95 latency
  const latencies = results
    .map((r) => r.latencyMs ?? 0)
    .sort((a, b) => a - b)
  const p95Index = Math.ceil(0.95 * latencies.length) - 1
  const latencyP95 = latencies[p95Index]

  const output: RunOutput = {
    timestamp: new Date().toISOString(),
    retrieval_mode: retrievalMode,
    aggregate,
    latency_p95_ms: latencyP95,
    per_query: results,
  }

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8')

  printSummary(output)
  console.log(`\nWritten: ${OUTPUT_PATH}`)
}

function aggregateResults(results: PerQueryResult[]): RunOutput['aggregate'] {
  const overall = aggregateGroup(results)
  const by_category: Record<string, CategoryAggregate> = {}
  const categories = Array.from(new Set(results.map((r) => r.category)))
  for (const cat of categories) {
    by_category[cat] = aggregateGroup(results.filter((r) => r.category === cat))
  }
  return { overall, by_category }
}

function aggregateGroup(group: PerQueryResult[]): CategoryAggregate {
  const fileMetric = group.filter((r) => r.file_metrics)
  const offTopic = group.filter((r) => r.off_topic_metrics)

  const agg: CategoryAggregate = { n: group.length }

  if (fileMetric.length > 0) {
    agg.hit_rate = round4(mean(fileMetric.map((r) => r.file_metrics!.hit_rate)))
    agg.precision = round4(
      mean(fileMetric.map((r) => r.file_metrics!.precision))
    )
    agg.recall = round4(mean(fileMetric.map((r) => r.file_metrics!.recall)))
    agg.mrr = round4(mean(fileMetric.map((r) => r.file_metrics!.mrr)))
  }

  if (offTopic.length > 0) {
    agg.off_topic_pass_rate = round4(
      mean(offTopic.map((r) => (r.off_topic_metrics!.pass ? 1 : 0)))
    )
  }

  return agg
}

function fmtNum(x: number | undefined): string {
  if (x === undefined || Number.isNaN(x)) return '   -'
  return x.toFixed(2).padStart(5)
}

function printSummary(out: RunOutput): void {
  const { overall, by_category } = out.aggregate

  console.log(`\n${'='.repeat(70)}`)
  console.log(`RAG Retrieval Eval`)
  console.log(`${out.timestamp}  mode=${out.retrieval_mode ?? 'unknown'}`)
  console.log('='.repeat(70))

  console.log('\nOVERALL')
  console.log(
    `  Hit Rate ${fmtNum(overall.hit_rate)}   Precision ${fmtNum(overall.precision)}   Recall ${fmtNum(overall.recall)}   MRR ${fmtNum(overall.mrr)}`
  )
  if (overall.off_topic_pass_rate !== undefined) {
    console.log(
      `  Off-topic pass rate ${fmtNum(overall.off_topic_pass_rate)}`
    )
  }
  if (out.latency_p95_ms !== undefined) {
    console.log(`  Latency p95 ${out.latency_p95_ms}ms`)
  }

  console.log('\nBY CATEGORY')
  console.log(
    `  ${'category'.padEnd(16)}  n  Hit   Prec  Recall  MRR   OffPass`
  )
  for (const [cat, agg] of Object.entries(by_category)) {
    console.log(
      `  ${cat.padEnd(16)}  ${String(agg.n).padStart(1)}  ${fmtNum(agg.hit_rate)}  ${fmtNum(agg.precision)}  ${fmtNum(agg.recall)}   ${fmtNum(agg.mrr)}   ${fmtNum(agg.off_topic_pass_rate)}`
    )
  }

  console.log('\nPER-QUERY DETAIL')
  for (const r of out.per_query) {
    const topRetrieved = r.retrieved[0]
    if (r.file_metrics) {
      const ok = r.file_metrics.hit_rate === 1 ? 'OK ' : 'NO '
      console.log(
        `  ${ok}${r.id}  ${r.category.padEnd(16)} hit=${r.file_metrics.hit_rate}  P=${r.file_metrics.precision.toFixed(2)}  R=${r.file_metrics.recall.toFixed(2)}  top=${topRetrieved?.file ?? '-'}`
      )
    } else if (r.off_topic_metrics) {
      const ok = r.off_topic_metrics.pass ? 'OK ' : 'NO '
      console.log(
        `  ${ok}${r.id}  ${r.category.padEnd(16)} off-topic pass=${r.off_topic_metrics.pass}  top-score=${r.off_topic_metrics.top_score.toFixed(3)}  top=${topRetrieved?.file ?? '-'}`
      )
    }
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

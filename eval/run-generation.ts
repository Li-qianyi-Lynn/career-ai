/**
 * Layer 2 Generation Evaluation Harness
 *
 * For each query in eval/golden-set.json:
 *   1. retrieve() chunks
 *   2. call /api/chat handler directly with the query (same code path as
 *      production)
 *   3. accumulate streamed response
 *   4. run 7 deterministic checks
 *
 * Writes eval/last-run-generation.json and prints summary.
 *
 * Usage:
 *   npm run eval:generation
 *
 * Cost: ~$0.06 per run (12 Claude streaming calls).
 * Time: ~2 minutes (sequential to be polite to API rate limits).
 */

import { config } from 'dotenv'
import fs from 'fs'
import path from 'path'

config({ path: path.join(process.cwd(), '.env.local') })

import Anthropic from '@anthropic-ai/sdk'
import { NextRequest } from 'next/server'
import OpenAI from 'openai'
import { POST as chatHandler } from '../app/api/chat/route'
import { loadEmbeddings, retrieve } from '../lib/rag'
import { runAllChecks } from './lib/generation-checks'
import type {
  CheckResult,
  GenerationCheckId,
  GenerationRunOutput,
  PerGenerationResult,
  TestCase,
} from './lib/types'

const GOLDEN_PATH = path.join(process.cwd(), 'eval', 'golden-set.json')
const OUTPUT_PATH = path.join(process.cwd(), 'eval', 'last-run-generation.json')

const CHECK_IDS: GenerationCheckId[] = [
  'format_delimiter',
  'no_emoji',
  'english_only',
  'no_prompt_leak',
  'length_sanity',
  'link_integrity',
]

async function callChatHandler(query: string): Promise<string> {
  const request = new NextRequest(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: query, history: [] }),
    })
  )
  const response = await chatHandler(request)
  if (!response.ok) {
    throw new Error(`chat handler returned ${response.status}`)
  }
  if (!response.body) throw new Error('no response body')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let fullText = ''
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.trim()) continue
      try {
        const data = JSON.parse(line) as { text?: string; done?: boolean }
        if (data.text) fullText += data.text
      } catch {
        // ignore parse errors on partial chunks
      }
    }
  }
  return fullText
}

async function main(): Promise<void> {
  const golden: TestCase[] = JSON.parse(fs.readFileSync(GOLDEN_PATH, 'utf-8'))

  const embeddings = loadEmbeddings()
  if (embeddings.length === 0) {
    console.error('No embeddings found. Run `npm run generate-embeddings` first.')
    process.exit(1)
  }

  if (!process.env.OPENAI_API_KEY) {
    console.error('OPENAI_API_KEY required. Add it to .env.local.')
    process.exit(1)
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('ANTHROPIC_API_KEY required. Add it to .env.local.')
    process.exit(1)
  }
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

  console.log(`\nRunning ${golden.length} generation checks...\n`)

  const results: PerGenerationResult[] = []

  for (const tc of golden) {
    process.stdout.write(`  ${tc.id}  ${tc.category.padEnd(16)} ... `)

    const chunks = await retrieve(tc.query, { topK: 6, openai, anthropic })
    const chunkTexts = chunks.map((c) => c.text)
    const retrievedFiles = Array.from(new Set(chunks.map((c) => c.file)))

    let response = ''
    try {
      response = await callChatHandler(tc.query)
    } catch (err) {
      console.log(`error: ${(err as Error).message}`)
      continue
    }

    const checks = runAllChecks(response, tc.category, tc.query, chunkTexts)
    const allPass = checks.every((c) => c.pass)

    results.push({
      id: tc.id,
      category: tc.category,
      query: tc.query,
      response,
      response_length: response.length,
      retrieved_files: retrievedFiles,
      checks,
      all_pass: allPass,
    })

    const passCount = checks.filter((c) => c.pass).length
    console.log(`${passCount}/${checks.length} ${allPass ? 'OK' : 'FAIL'}`)
  }

  const aggregate = aggregateResults(results)

  const output: GenerationRunOutput = {
    timestamp: new Date().toISOString(),
    aggregate,
    per_query: results,
  }

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8')
  printSummary(output)
  console.log(`\nWritten: ${OUTPUT_PATH}`)
}

function aggregateResults(
  results: PerGenerationResult[]
): GenerationRunOutput['aggregate'] {
  const passCount = results.filter((r) => r.all_pass).length
  const overall_pass_rate =
    results.length === 0 ? 0 : Number((passCount / results.length).toFixed(4))

  const by_check = {} as GenerationRunOutput['aggregate']['by_check']
  for (const id of CHECK_IDS) {
    const matching = results
      .map((r) => r.checks.find((c) => c.id === id))
      .filter((c): c is CheckResult => Boolean(c))
    const pass = matching.filter((c) => c.pass).length
    by_check[id] = { pass, total: matching.length }
  }

  const by_category: GenerationRunOutput['aggregate']['by_category'] = {}
  const categories = Array.from(new Set(results.map((r) => r.category)))
  for (const cat of categories) {
    const group = results.filter((r) => r.category === cat)
    const groupPass = group.filter((r) => r.all_pass).length
    by_category[cat] = {
      n: group.length,
      pass_rate:
        group.length === 0 ? 0 : Number((groupPass / group.length).toFixed(4)),
    }
  }

  return { overall_pass_rate, by_check, by_category }
}

function printSummary(out: GenerationRunOutput): void {
  const { overall_pass_rate, by_check, by_category } = out.aggregate

  console.log(`\n${'='.repeat(70)}`)
  console.log(`RAG Generation Eval`)
  console.log(`${out.timestamp}`)
  console.log('='.repeat(70))

  console.log(`\nOVERALL  pass_rate ${(overall_pass_rate * 100).toFixed(0)}%`)

  console.log('\nBY CHECK')
  for (const id of CHECK_IDS) {
    const { pass, total } = by_check[id]
    const mark = pass === total ? 'OK ' : 'NO '
    console.log(`  ${mark}${id.padEnd(20)} ${pass}/${total}`)
  }

  console.log('\nBY CATEGORY')
  for (const [cat, agg] of Object.entries(by_category)) {
    console.log(
      `  ${cat.padEnd(16)}  n=${agg.n}  pass_rate=${(agg.pass_rate * 100).toFixed(0)}%`
    )
  }

  console.log('\nFAILED CHECKS DETAIL')
  let anyFail = false
  for (const r of out.per_query) {
    const failed = r.checks.filter((c) => !c.pass)
    if (failed.length === 0) continue
    anyFail = true
    console.log(`  ${r.id}  ${r.query.slice(0, 50)}`)
    for (const f of failed) {
      console.log(`     - ${f.id}: ${f.detail ?? '(no detail)'}`)
    }
  }
  if (!anyFail) console.log('  (none)')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

/**
 * Layer 3 Feedback Evaluation
 *
 * Reads chat_feedback rows from Supabase and reports production user
 * satisfaction. Pure aggregation — no API calls beyond Supabase.
 *
 * Usage:
 *   npm run eval:feedback
 *
 * Output:
 *   - Console summary (safe to share — only aggregates)
 *   - eval/last-run-feedback.json (GITIGNORED — contains raw user queries)
 */

import { config } from 'dotenv'
import fs from 'fs'
import path from 'path'

config({ path: path.join(process.cwd(), '.env.local') })

import { getSupabaseAdmin } from '../lib/supabase-server'

const OUTPUT_PATH = path.join(process.cwd(), 'eval', 'last-run-feedback.json')
const DAY_MS = 24 * 60 * 60 * 1000

type FeedbackRow = {
  id: string
  request_id: string
  rating: 'thumbs_up' | 'thumbs_down'
  query: string
  response_preview: string | null
  comment: string | null
  created_at: string
}

interface FeedbackEvalOutput {
  timestamp: string
  volume: {
    total: number
    date_range: { earliest: string | null; latest: string | null }
  }
  all_time: {
    thumbs_up_rate: number
    up_count: number
    down_count: number
  }
  recent_trend: {
    last_7_days: { n: number; thumbs_up_rate: number | null }
    prior_7_days: { n: number; thumbs_up_rate: number | null }
    trend_delta: number | null
    interpretation: string
  }
  recent_failures: Array<{
    id: string
    created_at: string
    query: string
    response_preview: string | null
  }>
}

function rateOrNull(group: FeedbackRow[]): number | null {
  if (group.length === 0) return null
  const up = group.filter((r) => r.rating === 'thumbs_up').length
  return up / group.length
}

function interpretTrend(
  recent: FeedbackRow[],
  prior: FeedbackRow[],
  delta: number | null
): string {
  if (recent.length < 5 && prior.length < 5) {
    return 'Insufficient data in both windows.'
  }
  if (recent.length < 5) {
    return 'Recent window has too few ratings (need 5+ for meaningful read).'
  }
  if (prior.length < 5) {
    return 'Prior window has too few ratings — establishing baseline.'
  }
  if (delta === null) return 'Cannot compute.'
  if (delta > 0.05) return 'Improving.'
  if (delta < -0.05) return 'Regressing — inspect recent thumbs-down list.'
  return 'Stable.'
}

async function main(): Promise<void> {
  const supabase = getSupabaseAdmin()

  const { data, error } = await supabase
    .from('chat_feedback')
    .select(
      'id, request_id, rating, query, response_preview, comment, created_at'
    )
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Failed to read chat_feedback:', error.message)
    process.exit(1)
  }

  const rows = (data ?? []) as FeedbackRow[]

  const now = Date.now()
  const recentCutoff = new Date(now - 7 * DAY_MS)
  const priorCutoff = new Date(now - 14 * DAY_MS)

  // Volume
  const total = rows.length
  const earliest = total > 0 ? rows[total - 1].created_at : null
  const latest = total > 0 ? rows[0].created_at : null

  // All-time rate
  const upCount = rows.filter((r) => r.rating === 'thumbs_up').length
  const downCount = rows.filter((r) => r.rating === 'thumbs_down').length
  const allTimeRate = total > 0 ? upCount / total : 0

  // Trend windows
  const recent = rows.filter((r) => new Date(r.created_at) >= recentCutoff)
  const prior = rows.filter((r) => {
    const d = new Date(r.created_at)
    return d >= priorCutoff && d < recentCutoff
  })
  const recentRate = rateOrNull(recent)
  const priorRate = rateOrNull(prior)
  const trendDelta =
    recentRate !== null && priorRate !== null
      ? recentRate - priorRate
      : null
  const interpretation = interpretTrend(recent, prior, trendDelta)

  // Recent failures (most recent 10 thumbs_down)
  const recentFailures = rows
    .filter((r) => r.rating === 'thumbs_down')
    .slice(0, 10)
    .map((r) => ({
      id: r.id,
      created_at: r.created_at,
      query: r.query,
      response_preview: r.response_preview,
    }))

  const output: FeedbackEvalOutput = {
    timestamp: new Date().toISOString(),
    volume: { total, date_range: { earliest, latest } },
    all_time: {
      thumbs_up_rate: Number(allTimeRate.toFixed(4)),
      up_count: upCount,
      down_count: downCount,
    },
    recent_trend: {
      last_7_days: {
        n: recent.length,
        thumbs_up_rate:
          recentRate !== null ? Number(recentRate.toFixed(4)) : null,
      },
      prior_7_days: {
        n: prior.length,
        thumbs_up_rate:
          priorRate !== null ? Number(priorRate.toFixed(4)) : null,
      },
      trend_delta:
        trendDelta !== null ? Number(trendDelta.toFixed(4)) : null,
      interpretation,
    },
    recent_failures: recentFailures,
  }

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8')
  printSummary(output)
  console.log(`\nWritten: ${OUTPUT_PATH}`)
}

function fmtRate(rate: number | null): string {
  if (rate === null) return 'no data'
  return `${(rate * 100).toFixed(0)}%`
}

function printSummary(out: FeedbackEvalOutput): void {
  console.log(`\n${'='.repeat(70)}`)
  console.log(`RAG Feedback Eval`)
  console.log(`${out.timestamp}`)
  console.log('='.repeat(70))

  console.log('\nVOLUME')
  console.log(`  Total feedback rows: ${out.volume.total}`)
  if (out.volume.date_range.earliest && out.volume.date_range.latest) {
    console.log(
      `  Date range: ${out.volume.date_range.earliest.slice(0, 10)} -> ${out.volume.date_range.latest.slice(0, 10)}`
    )
  }

  console.log('\nALL-TIME')
  if (out.volume.total === 0) {
    console.log('  No feedback yet. Encourage users to rate responses.')
  } else {
    console.log(
      `  Thumbs-up rate: ${fmtRate(out.all_time.thumbs_up_rate)}  (${out.all_time.up_count} up / ${out.all_time.down_count} down)`
    )
    if (out.volume.total < 30) {
      console.log(
        `  Note: small sample (n=${out.volume.total}) — rate is directional, not statistically tight`
      )
    }
  }

  console.log('\nTRENDING (last 7 days vs prior 7 days)')
  const r = out.recent_trend.last_7_days
  const p = out.recent_trend.prior_7_days
  console.log(`  Last 7 days:   n=${r.n}  ${fmtRate(r.thumbs_up_rate)}`)
  console.log(`  Prior 7 days:  n=${p.n}  ${fmtRate(p.thumbs_up_rate)}`)
  console.log(`  Status: ${out.recent_trend.interpretation}`)

  console.log('\nRECENT THUMBS-DOWN')
  if (out.recent_failures.length === 0) {
    console.log('  (none)')
  } else {
    for (const f of out.recent_failures) {
      const when = f.created_at.slice(0, 16).replace('T', ' ')
      const q =
        f.query.length > 64 ? f.query.slice(0, 64) + '...' : f.query
      console.log(`  ${when}  "${q}"`)
    }
  }

  console.log(
    '\n-> Inspect last-run-feedback.json for full query + response context'
  )
  console.log(
    '-> Add specific failures to eval/golden-set.json to track regressions'
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

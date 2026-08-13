/**
 * CI regression check — compare fresh eval results against committed baseline.
 *
 * Reads two JSON files (baseline + current), compares key metrics,
 * exits with code 1 if any metric regresses by more than the threshold.
 *
 * Usage:
 *   tsx eval/ci-check.ts <baseline.json> <current.json> [threshold]
 *
 * Example:
 *   tsx eval/ci-check.ts eval/.baseline-retrieval.json eval/last-run.json 0.05
 */

import fs from 'fs'

interface Aggregate {
  hit_rate?: number
  precision?: number
  recall?: number
  mrr?: number
  off_topic_pass_rate?: number
}

interface RunFile {
  aggregate: {
    overall: Aggregate
  }
}

interface GenRunFile {
  aggregate: {
    overall_pass_rate: number
    by_check: Record<string, { pass: number; total: number }>
  }
}

const RETRIEVAL_METRICS: (keyof Aggregate)[] = [
  'hit_rate',
  'precision',
  'recall',
  'mrr',
  'off_topic_pass_rate',
]

function main() {
  const [baselinePath, currentPath, thresholdArg] = process.argv.slice(2)
  if (!baselinePath || !currentPath) {
    console.error('Usage: tsx eval/ci-check.ts <baseline.json> <current.json> [threshold]')
    process.exit(1)
  }

  const threshold = parseFloat(thresholdArg ?? '0.10')

  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf-8'))
  const current = JSON.parse(fs.readFileSync(currentPath, 'utf-8'))

  // Detect file type: retrieval (has aggregate.overall.hit_rate) vs generation (has aggregate.overall_pass_rate)
  const isGeneration = 'overall_pass_rate' in (baseline.aggregate ?? {})

  if (isGeneration) {
    checkGeneration(baseline as GenRunFile, current as GenRunFile, threshold)
  } else {
    checkRetrieval(baseline as RunFile, current as RunFile, threshold)
  }
}

function checkRetrieval(baseline: RunFile, current: RunFile, threshold: number) {
  console.log(`\nRetrieval regression check (threshold: ${threshold})`)
  console.log('='.repeat(55))

  let failures = 0

  for (const metric of RETRIEVAL_METRICS) {
    const base = baseline.aggregate.overall[metric]
    const curr = current.aggregate.overall[metric]
    if (base === undefined || curr === undefined) continue

    const delta = curr - base
    const regressed = delta < -threshold
    const mark = regressed ? 'FAIL' : delta < 0 ? 'WARN' : ' OK '

    console.log(
      `  ${mark}  ${metric.padEnd(22)} ${base.toFixed(4)} → ${curr.toFixed(4)}  (${delta >= 0 ? '+' : ''}${delta.toFixed(4)})`
    )

    if (regressed) failures++
  }

  console.log()
  if (failures > 0) {
    console.error(`${failures} metric(s) regressed beyond threshold. Failing build.`)
    process.exit(1)
  }
  console.log('All metrics within threshold.')
}

function checkGeneration(baseline: GenRunFile, current: GenRunFile, threshold: number) {
  console.log(`\nGeneration regression check (threshold: ${threshold})`)
  console.log('='.repeat(55))

  let failures = 0

  // Overall pass rate
  const basePR = baseline.aggregate.overall_pass_rate
  const currPR = current.aggregate.overall_pass_rate
  const deltaPR = currPR - basePR
  const regressedPR = deltaPR < -threshold
  const markPR = regressedPR ? 'FAIL' : deltaPR < 0 ? 'WARN' : ' OK '
  console.log(
    `  ${markPR}  ${'overall_pass_rate'.padEnd(22)} ${basePR.toFixed(4)} → ${currPR.toFixed(4)}  (${deltaPR >= 0 ? '+' : ''}${deltaPR.toFixed(4)})`
  )
  if (regressedPR) failures++

  // Per-check pass rates
  for (const [checkId, baseStat] of Object.entries(baseline.aggregate.by_check)) {
    const currStat = current.aggregate.by_check[checkId]
    if (!currStat) continue

    const baseRate = baseStat.total > 0 ? baseStat.pass / baseStat.total : 1
    const currRate = currStat.total > 0 ? currStat.pass / currStat.total : 1
    const delta = currRate - baseRate
    const regressed = delta < -threshold
    const mark = regressed ? 'FAIL' : delta < 0 ? 'WARN' : ' OK '

    console.log(
      `  ${mark}  ${checkId.padEnd(22)} ${baseRate.toFixed(4)} → ${currRate.toFixed(4)}  (${delta >= 0 ? '+' : ''}${delta.toFixed(4)})`
    )
    if (regressed) failures++
  }

  console.log()
  if (failures > 0) {
    console.error(`${failures} metric(s) regressed beyond threshold. Failing build.`)
    process.exit(1)
  }
  console.log('All metrics within threshold.')
}

main()

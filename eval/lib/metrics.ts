import type {
  FileLevelMetrics,
  OffTopicMetrics,
  RetrievedChunkRecord,
} from './types'

/**
 * File-level metrics: compares the FILES of retrieved chunks against
 * the expected files for the query.
 *
 * - precision: slot-based — fraction of retrieved chunk slots whose file
 *   is in expected (penalizes wasting slots on the wrong files)
 * - recall: file-based — fraction of expected files that appear in
 *   any retrieved chunk (penalizes missing relevant files entirely)
 * - mrr: position (1-indexed) of first chunk whose file is expected,
 *   reciprocal
 * - hit_rate: 1 if at least one retrieved chunk's file is expected
 */
export function computeFileMetrics(
  retrieved: RetrievedChunkRecord[],
  expectedFiles: string[]
): FileLevelMetrics {
  const expectedSet = new Set(expectedFiles)
  const retrievedFiles = retrieved.map((c) => c.file)

  const matchedSlots = retrievedFiles.filter((f) => expectedSet.has(f))
  const precision =
    retrievedFiles.length === 0 ? 0 : matchedSlots.length / retrievedFiles.length

  const uniqueRetrieved = new Set(retrievedFiles)
  const recallNumerator = expectedFiles.filter((f) => uniqueRetrieved.has(f))
    .length
  const recall =
    expectedFiles.length === 0 ? 0 : recallNumerator / expectedFiles.length

  const firstRank =
    retrievedFiles.findIndex((f) => expectedSet.has(f)) + 1
  const mrr = firstRank > 0 ? 1 / firstRank : 0

  const hit_rate = matchedSlots.length > 0 ? 1 : 0

  return { hit_rate, precision, recall, mrr }
}

/**
 * Off-topic metrics: when expected_files is empty, the system should
 * NOT return strong matches. We measure pass = (top-1 similarity score
 * is below a "this is genuinely relevant" threshold).
 */
export function computeOffTopicMetrics(
  retrieved: RetrievedChunkRecord[],
  threshold = 0.5
): OffTopicMetrics {
  const topScore = retrieved[0]?.score ?? 0
  return { pass: topScore < threshold, top_score: topScore }
}

/** Helper: mean of a number array, NaN for empty arrays. */
export function mean(xs: number[]): number {
  if (xs.length === 0) return NaN
  return xs.reduce((a, b) => a + b, 0) / xs.length
}

/** Helper: round to 4 decimal places. */
export function round4(x: number): number {
  return Number(x.toFixed(4))
}

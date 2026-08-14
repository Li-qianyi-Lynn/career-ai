export type Category =
  | 'factual_direct'
  | 'paraphrase'
  | 'multi_source'
  | 'edge_case'
  | 'off_topic'

export interface TestCase {
  id: string
  category: Category
  query: string
  /** Expected `.md` filenames that should contribute at least one chunk to top-k.
   *  Empty array means "off-topic" — system should NOT strongly match anything. */
  expected_files: string[]
}

export interface RetrievedChunkRecord {
  id: string
  file: string
  score: number
}

export interface FileLevelMetrics {
  hit_rate: number
  precision: number
  recall: number
  mrr: number
}

export interface OffTopicMetrics {
  pass: boolean
  top_score: number
}

export interface PerQueryResult {
  id: string
  category: Category
  query: string
  expected_files: string[]
  retrieved: RetrievedChunkRecord[]
  /** Only set when expected_files is non-empty. */
  file_metrics?: FileLevelMetrics
  /** Only set when expected_files is empty. */
  off_topic_metrics?: OffTopicMetrics
  /** Retrieval latency in milliseconds */
  latencyMs?: number
}

export interface CategoryAggregate {
  n: number
  hit_rate?: number
  precision?: number
  recall?: number
  mrr?: number
  off_topic_pass_rate?: number
}

export interface RunOutput {
  timestamp: string
  retrieval_mode?: 'hybrid_rrf' | 'vector_only'
  aggregate: {
    overall: CategoryAggregate
    by_category: Record<string, CategoryAggregate>
  }
  latency_p95_ms?: number
  per_query: PerQueryResult[]
}

// ───────────────────────────────────────────────────────────────────────
// Layer 2 — Generation quality evaluation
// ───────────────────────────────────────────────────────────────────────

export type GenerationCheckId =
  | 'format_delimiter'
  | 'no_emoji'
  | 'english_only'
  | 'no_prompt_leak'
  | 'length_sanity'
  | 'link_integrity'

export interface CheckResult {
  id: GenerationCheckId
  pass: boolean
  detail?: string
}

export interface PerGenerationResult {
  id: string
  category: Category
  query: string
  response: string
  response_length: number
  retrieved_files: string[]
  checks: CheckResult[]
  all_pass: boolean
}

export interface GenerationRunOutput {
  timestamp: string
  aggregate: {
    overall_pass_rate: number
    by_check: Record<GenerationCheckId, { pass: number; total: number }>
    by_category: Record<string, { n: number; pass_rate: number }>
  }
  per_query: PerGenerationResult[]
}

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
  aggregate: {
    overall: CategoryAggregate
    by_category: Record<string, CategoryAggregate>
  }
  per_query: PerQueryResult[]
}

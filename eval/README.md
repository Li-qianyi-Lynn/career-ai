# RAG Retrieval Evaluation

A lightweight test harness for verifying that the chatbot retrieves the right knowledge-base chunks for representative queries. Run after any change that could affect retrieval quality:

- adding, removing, or editing files in `knowledge-base/`
- regenerating `embeddings.json`
- changing the embedding model or chunking strategy
- modifying `lib/rag.ts`

## Quick Start

```bash
npm run eval:retrieval
```

Takes ~30 seconds and costs ~$0.01 (OpenAI embedding calls only). Writes `eval/last-run.json` — commit it after a run so `git diff` reveals how a change moved each query's scores.

## What Gets Evaluated

`eval/golden-set.json` defines 12 hand-curated test cases across five categories:

| Category | What it tests | Count |
|---|---|---|
| `factual_direct` | Simple direct lookups ("What does R2G do?") | 3 |
| `paraphrase` | Same intent, different wording ("feel like a fraud") | 3 |
| `multi_source` | Answers that span multiple files | 2 |
| `edge_case` | R2G-specific rules (e.g., male participation) | 2 |
| `off_topic` | Queries that should NOT match anything | 2 |

Each non-off-topic case lists `expected_files` — markdown filenames that should contribute at least one chunk to the top-6 retrieval.

## Metrics

### File-level

- **Hit Rate** — did any retrieved chunk's file appear in `expected_files`?
- **Precision** — of the 6 chunk slots, how many came from expected files?
- **Recall** — of the expected files, how many appeared in retrieval?
- **MRR** — reciprocal rank of the first expected-file chunk

### Off-topic

For queries with `expected_files: []`, we check that the top-1 similarity score is **below 0.5**. A high score on a chocolate-cake question means RAG is fabricating relevance.

## Healthy Score Reference

| Metric | Healthy | Watch | Regression |
|---|---|---|---|
| Hit Rate (overall) | ≥ 0.90 | 0.75-0.90 | < 0.75 |
| Precision | ≥ 0.50 | 0.30-0.50 | < 0.30 |
| Recall | ≥ 0.80 | 0.60-0.80 | < 0.60 |
| MRR | ≥ 0.70 | 0.50-0.70 | < 0.50 |
| Off-topic pass rate | ≥ 0.80 | 0.60-0.80 | < 0.60 |

These are guidelines for a ~150-chunk knowledge base. Re-baseline as the KB grows.

## Setup

The eval reuses the app's `.env.local`:

```env
OPENAI_API_KEY=sk-...   # required (embeddings for retrieval)
```

Embeddings must exist:

```bash
npm run generate-embeddings
```

## Adding Test Cases

Edit `eval/golden-set.json`. Each entry needs:

```jsonc
{
  "id": "Q13",                          // unique
  "category": "factual_direct",         // one of the five categories
  "query": "How do I find a mentor?",   // exact user phrasing
  "expected_files": [                   // .md files (without path); empty = off-topic
    "networking.md"
  ]
}
```

Re-run to see the new case in the report. Keep the set lean and category-balanced; aim for 15-25 cases at most. Quality of test cases matters more than quantity.

## Files

```
eval/
├── README.md                ← this file
├── golden-set.json          ← test cases (committed, hand-maintained)
├── run-retrieval.ts         ← runner
├── lib/
│   ├── types.ts             ← shared types
│   └── metrics.ts           ← file-level metric math
└── last-run.json            ← latest run output (committed, for git-diff trending)
```

## CI Integration (future)

A natural follow-up: run `npm run eval:retrieval` on every PR that touches `knowledge-base/` or `lib/rag.ts`, and fail the build if any aggregate metric regresses by more than ~5 points vs the previous `last-run.json`. The structured JSON output is designed for exactly this.

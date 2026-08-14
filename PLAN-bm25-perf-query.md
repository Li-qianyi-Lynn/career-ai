# Plan: BM25 + Performance + Query Understanding

## Context

JD 的 preferred qualifications 要求搜索/IR 概念（BM25、倒排索引、ANN）、数据处理框架、性能分析。当前 `retrieve()` 是纯向量搜索，没有关键词检索路径。embeddings 每次请求从磁盘重读 4.5MB JSON，生成脚本串行调 API。这三项改动让简历从"只会调 embedding API"变成"懂搜索基础设施"。

**当前基线 (last-run.json):**
- Hit Rate: 1.0 | Precision: 0.6833 | Recall: 0.95 | MRR: 0.95
- Paraphrase MRR: 0.8333 (Q05 top-1 是错误文件)

---

## Phase 1: Performance — 缓存 + 批量 Embedding（先做，30 min）

> 用户原话："投入 30 分钟，拿到两个真数字。先做这个。"

### 1a. Module-level embedding cache (`lib/rag.ts`)

- 加 `let _embeddingsCache: DocChunk[] | null = null`
- `loadEmbeddings()` 改为 cache-through：命中直接返回，未命中时读盘并缓存
- 加 `clearEmbeddingsCache()` 导出（供脚本/测试用）
- 效果：单次请求从读盘 2 次 → 读盘 1 次；eval 12 条从读盘 13 次 → 1 次

### 1b. Batch embedding generation (`scripts/generate-embeddings.ts` + `lib/rag.ts`)

- `lib/rag.ts` 新增 `embedTexts(texts[], openai)` — 调 OpenAI batch API（input 传数组）
- `generate-embeddings.ts` 改为分批 + 并发：
  - `BATCH_SIZE = 20`（~20 chunks/call，远低于 token 上限）
  - `CONCURRENCY = 3`（3 个并发 batch）
  - 150 chunks → 8 batches → 3 轮 API 调用（原来 150 轮）
- 记录 `startTime / elapsed`，打印前后对比

### 1c. Timing instrumentation

- `retrieve()` 内加 `performance.now()` 计时，log `loadMs / embedMs / rankMs / totalMs`
- `eval/run-retrieval.ts` 收集每条 latency，输出 p95
- `eval/lib/types.ts` 的 `PerQueryResult` 加 `latencyMs?: number`

**验证：** `npm run generate-embeddings` 对比前后耗时 → `npm run eval:retrieval` 确认指标不变 + p95 下降

---

## Phase 2: BM25 + 倒排索引 + RRF 融合（核心，~2 hr）

### 2a. 新建 `lib/tokenizer.ts`（~80 行）

**Bilingual tokenizer，中英文混合处理：**

```typescript
export interface Token { term: string; position: number }
export function tokenize(text: string): Token[]
export function simpleStem(word: string): string
export const STOPWORDS: ReadonlySet<string>
```

- 英文：lowercase → split on non-alphanumeric → stopword filter → simpleStem（strip -ing/-ed/-ly/-s 等 12 条规则）
- 中文：逐字符切分（CJK Unified Ideographs U+4E00-U+9FFF）
- 混合文本：逐字符扫描，按 Unicode 范围分流到不同 pipeline
- Markdown 语法（`#`, `*`, `[]()` 等）预处理去除

### 2b. 新建 `lib/bm25.ts`（~180 行）

**真倒排索引 + 手写 BM25：**

```typescript
// 数据结构
export interface Posting {
  docId: number
  termFreq: number
  positions: number[]     // 面试加分：支持 phrase query 扩展
}
export type PostingList = Posting[]
export interface InvertedIndex {
  dictionary: Map<string, PostingList>  // term → posting list（按 docId 排序）
  docLengths: number[]
  avgDocLength: number
  numDocs: number
}

// 核心函数
export function buildInvertedIndex(docs: {id: number, text: string}[]): InvertedIndex
export function bm25Search(query: string, index: InvertedIndex, opts?: {topK?, k1?, b?}): {docId: number, score: number}[]
export function serializeIndex(index: InvertedIndex): SerializedIndex
export function deserializeIndex(data: SerializedIndex): InvertedIndex
```

- `buildInvertedIndex`: 对每个 doc 调 `tokenize()`，构建 posting list（自然按 docId 排序 — 面试可聊 skip list）
- `bm25Search`: 
  - IDF = `log((N - df + 0.5) / (df + 0.5) + 1)`
  - score = `IDF * (tf * (k1+1)) / (tf + k1 * (1 - b + b * dl/avgdl))`
  - 默认 `k1=1.2, b=0.75`
- 序列化/反序列化：`Map` ↔ `Record` 转换，JSON 持久化

### 2c. 修改 `scripts/generate-embeddings.ts`

- 在写入 embeddings.json 之后，调用 `buildInvertedIndex()` 构建索引
- 写入 `knowledge-base/bm25-index.json`
- 打印统计：`{terms} terms, {numDocs} docs`

### 2d. 修改 `lib/rag.ts` — hybrid retrieve + RRF

```typescript
// 新增
export function loadBm25Index(): InvertedIndex | null  // 同样带 module-level cache
function rrfFuse(vectorResults, bm25Results, k=60): {docId, score}[]

// 修改 retrieve()
export async function retrieve(query, options): Promise<DocChunk[]> {
  // 1. Vector path（现有逻辑），取 topK*2 候选
  // 2. BM25 path（新增），取 topK*2 候选
  // 3. RRF fusion: score = Σ 1/(k + rank)，k=60
  // 4. 返回 fused top-K
  // 降级：无 bm25-index.json 时退回纯向量（向后兼容）
}
```

- RRF score 范围 ~0.001-0.033，远低于 off-topic 阈值 0.5 → off-topic 检测自动通过
- 两路各取 topK*2=12 候选再融合，保证覆盖率

### 2e. 修改 `eval/run-retrieval.ts`（微调）

- 加 BM25 index 加载状态日志
- `RunOutput` 加 `retrieval_mode?: 'hybrid_rrf' | 'vector_only'`
- `eval/lib/types.ts` 对应加字段

**验证：** `npm run generate-embeddings`（生成 bm25-index.json）→ `npm run eval:retrieval` → `git diff eval/last-run.json` 看 precision/recall 变化

---

## Phase 3: Query Understanding — Claude 改写（~45 min）

### 3a. `lib/rag.ts` 新增 `rewriteQuery()`

```typescript
export async function rewriteQuery(query: string, anthropic: Anthropic): Promise<string>
```

- 用 Claude Haiku（`claude-haiku-4-5-20251001`），max_tokens=150
- Prompt: "Rewrite this user question into a clear, explicit search query for a career development knowledge base. Replace colloquial language with standard terms. Output ONLY the rewritten query."
- 成本：~$0.00002/query，eval 12 条 ~$0.0002
- 延迟：~300ms（可接受，后面 Claude 生成要 2-5 秒）

### 3b. 扩展 `retrieve()` 签名

```typescript
options: {
  topK?: number
  openai: OpenAI
  anthropic?: Anthropic   // 传入则启用 query rewriting
  rewrite?: boolean        // 默认 true（当 anthropic 存在时）
}
```

- 改写在 embedding 之前发生，改写后的 query 同时用于 vector path 和 BM25 path
- 改写失败时静默降级到原始 query
- Log `{ event: 'query_rewrite', original, rewritten }`

### 3c. 更新调用方

- `app/api/chat/route.ts`: 已有 `anthropic` 实例，传入 `retrieve()` 即可
- `eval/run-retrieval.ts`: 初始化 Anthropic client（`ANTHROPIC_API_KEY`），传入 `retrieve()`
- `eval/run-generation.ts`: 同上

**预期提升（paraphrase 类）：**
- Q05 "shy and bad at small talk" → 改写为 "introvert networking communication tips" → introvert.md 升到 top-1
- Q05 MRR: 0.5 → 1.0 → paraphrase MRR: 0.8333 → 1.0 → overall MRR: 0.95 → ~0.97+

**验证：** `npm run eval:retrieval` → 对比 paraphrase 类 precision/recall/MRR

---

## 实施顺序 & 文件清单

| 顺序 | 文件 | 操作 |
|---|---|---|
| 1 | `lib/rag.ts` | 加 cache + `embedTexts()` + timing |
| 2 | `scripts/generate-embeddings.ts` | 改批量 + 并发 |
| 3 | `eval/run-retrieval.ts` + `eval/lib/types.ts` | 加 latency + retrieval_mode |
| — | **跑 eval 确认指标不变 + 拿到 p95 数字** | |
| 4 | `lib/tokenizer.ts` | 新建 |
| 5 | `lib/bm25.ts` | 新建 |
| 6 | `scripts/generate-embeddings.ts` | 追加 BM25 index 生成 |
| 7 | `lib/rag.ts` | 加 `loadBm25Index()` + `rrfFuse()` + 改 `retrieve()` |
| 8 | `eval/run-retrieval.ts` | 加 BM25 日志 |
| — | **跑 eval 对比 hybrid vs vector-only** | |
| 9 | `lib/rag.ts` | 加 `rewriteQuery()` + 扩展 `retrieve()` 签名 |
| 10 | `app/api/chat/route.ts` | 传 anthropic |
| 11 | `eval/run-retrieval.ts` + `eval/run-generation.ts` | 传 anthropic |
| — | **跑 eval 对比 paraphrase 提升** | |

## 风险

| 风险 | 缓解 |
|---|---|
| RRF score 语义变了（不再是 cosine） | Off-topic 阈值 0.5 >> RRF max ~0.033，自动通过 |
| 中文字符级切分误匹配 | IDF 自然降权高频字 + vector path 语义兜底 |
| Query rewrite 改坏 off-topic query | 验证 eval off-topic pass rate 不变 |
| embeddings.json 和 bm25-index.json 不同步 | 同一脚本同时生成，文档说明 |

# 前端面试准备 — career-chatbot 项目技术栈详解

> 本文档针对 React 前端面试，梳理本项目用到的所有前端技术点，附面试常见问法与答题思路。

---

## 目录
1. [整体架构](#1-整体架构)
2. [Next.js 14 核心特性](#2-nextjs-14-核心特性)
3. [React 18 Hooks 实战](#3-react-18-hooks-实战)
4. [TypeScript 类型设计](#4-typescript-类型设计)
5. [Streaming 流式响应](#5-streaming-流式响应)
6. [CSS 样式系统](#6-css-样式系统)
7. [状态管理模式](#7-状态管理模式)
8. [无障碍（Accessibility）](#8-无障碍accessibility)
9. [性能优化手段](#9-性能优化手段)
10. [第三方库使用](#10-第三方库使用)
11. [后端集成（Supabase + RAG）](#11-后端集成supabase--rag)
12. [高频面试问题 & 答题要点](#12-高频面试问题--答题要点)

---

## 1. 整体架构

```
career-chatbot/
├── app/                      # Next.js App Router
│   ├── layout.tsx            # 根布局（字体、metadata、viewport）
│   ├── page.tsx              # 首页（Server Component）
│   ├── globals.css           # 全局样式
│   └── api/
│       ├── chat/route.ts     # AI 对话 API Route
│       └── paw-prints/       # 留言板 API Route
├── components/
│   ├── ChatInterface.tsx     # 主聊天组件（Client Component）
│   └── PawPrints.tsx         # 留言板浮窗（Client Component）
├── lib/
│   ├── rag.ts                # RAG 检索增强生成逻辑
│   ├── paw-prints.ts         # 类型定义
│   └── supabase-server.ts    # Supabase 服务端客户端
└── knowledge-base/           # Markdown 知识库文件
```

**面试要点：** 能说清楚 App Router 与 Pages Router 的区别，以及 Server Component vs Client Component 的边界划分。

---

## 2. Next.js 14 核心特性

### 2.1 App Router

`app/page.tsx` 是默认的 Server Component（无 `'use client'` 指令）：

```tsx
// app/page.tsx — Server Component
export default function Home() {
  return (
    <div className="container">
      <ChatInterface />   {/* Client Component */}
      <PawPrints />       {/* Client Component */}
    </div>
  )
}
```

**Server Component 优点：**
- 在服务端渲染，减少客户端 JS bundle 体积
- 可以直接访问服务端资源（数据库、文件系统），无需 API 层
- 不参与 React hydration

### 2.2 Route Handlers（API Routes）

`app/api/chat/route.ts` 使用 Next.js 14 的 Route Handler，替代了旧版 `pages/api/`:

```ts
import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  const { message, history } = await request.json()
  // ...
  return new Response(readable, { headers: { ... } })
}
```

**关键点：**
- 支持返回原生 `Response` 对象（用于 Streaming）
- `NextRequest` 扩展了标准 Web `Request`
- 只有 HTTP 方法名（GET/POST 等）才会被路由匹配

### 2.3 Metadata API 与 Viewport

```ts
// app/layout.tsx
import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = {
  title: 'Rise2gether AI Career Coach',
  description: '...',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',  // 适配 iPhone 刘海屏 safe area
}
```

Next.js 14 将 `viewport` 从 `metadata` 中拆分出来，是一个 Breaking Change。

### 2.4 next/font 字体优化

```ts
import { Nunito } from 'next/font/google'

const nunito = Nunito({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',         // 字体加载期间先用系统字体，加载完毕再切换
  variable: '--font-nunito', // 生成 CSS 变量供全局使用
})
```

**面试问点：** `font-display: swap` 的作用？`next/font` 如何消除 CLS（Cumulative Layout Shift）？

> `next/font` 在构建时将字体内联到 CSS，避免了运行时的网络请求，同时通过 `size-adjust` 等 CSS 属性让 fallback 字体与目标字体尺寸接近，从而消除 CLS。

---

## 3. React 18 Hooks 实战

### 3.1 useState — 复杂状态对象

```ts
// ChatInterface.tsx
const [messages, setMessages] = useState<Message[]>([
  { role: 'assistant', content: WELCOME_MESSAGE },
])
const [input, setInput] = useState('')
const [isLoading, setIsLoading] = useState(false)
```

**不可变更新模式（Immutable Update）：**
```ts
// 追加消息：展开前一个数组，不直接 push
setMessages((prev) => [...prev, { role: 'user', content: userMessage }])

// 更新最后一条消息（Streaming 实时更新）
setMessages((prev) => {
  const next = [...prev]           // 浅拷贝
  const last = next[next.length - 1]
  next[next.length - 1] = { ...last, content: fullText } // 替换对象
  return next
})
```

**面试要点：** 为什么用 `setState(prev => ...)` 而不是直接 `setState(messages)`？

> 在异步回调（如 `stream.on`）中，闭包捕获的 `messages` 是旧值（stale closure）。使用函数式更新可以始终拿到最新的 state，避免数据丢失。

### 3.2 useRef — DOM 引用与滚动控制

```ts
const messagesEndRef = useRef<HTMLDivElement>(null)

const scrollToBottom = () => {
  messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
}

useEffect(() => {
  scrollToBottom()
}, [messages]) // 每次消息列表更新后，滚动到底部

// JSX 中挂载
<div ref={messagesEndRef} />
```

**面试要点：** `useRef` vs `useState` 的区别？

> `useRef` 的值变化不会触发重渲染，适合存储 DOM 引用或需要跨渲染周期保持、但不需要触发 UI 更新的值（计时器 ID、上一次渲染值等）。

### 3.3 useEffect — 副作用管理

```ts
// PawPrints.tsx — 依赖项驱动的数据获取
useEffect(() => {
  if (open && tab === 'read') fetchList()
}, [open, tab, fetchList]) // 当弹窗打开且切换到"读"标签时拉取数据
```

**面试要点：** 什么情况下需要在 `useEffect` 中返回清理函数？

> 订阅事件监听、WebSocket 连接、定时器、AbortController 等需要在组件卸载时取消的副作用，都应该在返回函数中清理，否则会造成内存泄漏或在卸载后的组件上 setState。

### 3.4 useCallback — 稳定函数引用

```ts
// PawPrints.tsx
const fetchList = useCallback(async () => {
  setLoading(true)
  // ...
}, []) // 空依赖数组：函数引用在组件生命周期内不变
```

**面试要点：** 为什么这里用 `useCallback`？

> `fetchList` 被传入 `useEffect` 的依赖数组 `[open, tab, fetchList]`。如果不用 `useCallback`，每次渲染都会创建新的函数引用，导致 `useEffect` 无限触发。

---

## 4. TypeScript 类型设计

### 4.1 接口定义

```ts
// 消息类型
interface Message {
  role: 'user' | 'assistant'    // 联合类型（Union Type）
  content: string
  summary?: string               // 可选属性
  expanded?: boolean
}

// 枚举类型用 type alias + as const
export type PawPrintType = 'reflection' | 'question' | 'topic_for_r2g'

export interface PawPrint {
  id: string
  type: PawPrintType
  content: string
  nickname?: string
  createdAt: string
}
```

### 4.2 泛型使用

```ts
// useRef 泛型指定 DOM 类型
const messagesEndRef = useRef<HTMLDivElement>(null)

// useState 泛型
const [list, setList] = useState<PawPrint[]>([])
const [error, setError] = useState<string | null>(null)
```

### 4.3 类型收窄（Type Narrowing）

```ts
// 流式解析时的类型断言
const data = JSON.parse(line) as { text?: string; done?: boolean; error?: string }
if (data.error) throw new Error(data.error) // 收窄：data.error 存在
if (data.text) { /* 处理文本 */ }           // 收窄：data.text 存在
```

### 4.4 Record 工具类型

```ts
const TYPE_LABELS: Record<PawPrintType, string> = {
  reflection: 'Reflection',
  question: 'Question',
  topic_for_r2g: 'Topic I'd like to see in R2G',
}
// Record<K, V> 相当于 { [key in K]: V }，确保所有 key 都被覆盖
```

---

## 5. Streaming 流式响应

这是项目最核心的技术点，对应 AI 对话的实时打字效果。

### 5.1 服务端：ReadableStream + NDJSON

```ts
// app/api/chat/route.ts
const encoder = new TextEncoder()
const readable = new ReadableStream({
  start(controller) {
    stream.on('text', (textDelta: string) => {
      // 每次收到 AI 文字片段，推送一行 JSON（NDJSON 格式）
      controller.enqueue(encoder.encode(JSON.stringify({ text: textDelta }) + '\n'))
    })
    stream.done().then(() => {
      controller.enqueue(encoder.encode(JSON.stringify({ done: true }) + '\n'))
      controller.close()
    })
  },
})

return new Response(readable, {
  headers: {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  },
})
```

**NDJSON（Newline Delimited JSON）：** 每行是一个独立的 JSON 对象，适合流式传输。

### 5.2 客户端：ReadableStreamDefaultReader

```ts
// components/ChatInterface.tsx
const reader = response.body?.getReader()  // 获取流读取器
const decoder = new TextDecoder()          // 将 Uint8Array 解码为字符串

let buffer = ''   // 处理跨 chunk 的不完整 JSON 行

while (true) {
  const { done, value } = await reader.read()
  if (done) break

  buffer += decoder.decode(value, { stream: true }) // stream:true 保留不完整字符
  const lines = buffer.split('\n')
  buffer = lines.pop() ?? ''  // 保留最后一个不完整的行到下次处理

  for (const line of lines) {
    if (!line.trim()) continue
    try {
      const data = JSON.parse(line)
      if (data.text) {
        fullText += data.text
        setMessages(prev => /* 更新最后一条消息 */)
      }
    } catch (parseErr) {
      if (parseErr instanceof SyntaxError) continue  // 忽略不完整 JSON
      throw parseErr
    }
  }
}
```

**面试要点：** 为什么需要 `buffer` 缓冲区？

> 网络传输的 chunk 不一定按 JSON 行对齐。一行 JSON 可能被切分在两个 chunk 里（例如第一个 chunk 结尾是 `{"tex`，第二个 chunk 开头是 `t":"hello"}\n`）。用 buffer 拼接，每次处理完整的行，最后一行（可能不完整）留到下一个 chunk 继续拼接。

### 5.3 摘要/详情展开模式

AI 返回的内容用分隔符拆成两段：

```ts
const DETAILS_DELIMITER = '\n---DETAILS---\n'

const parts = fullText.split(DETAILS_DELIMITER)
const hasDetails = parts.length >= 2
const summary = hasDetails ? parts[0].trim() : undefined
// 先展示 summary，用户点击 "More details" 后展示完整 content
```

---

## 6. CSS 样式系统

项目使用**纯 CSS（全局 CSS + CSS 自定义属性）**，没有使用 Tailwind 或 CSS Modules。

### 6.1 CSS 自定义属性（CSS Variables）

```css
:root {
  --r2-primary: #6B2D3C;
  --r2-primary-hover: #7B3A4A;
  --r2-bg: #FAF8F5;
  --r2-border: rgba(107, 45, 60, 0.18);
  --r2-shadow: rgba(107, 45, 60, 0.08);
  /* iOS safe area 适配 */
  --safe-area-bottom: env(safe-area-inset-bottom, 0px);
  --safe-area-top: env(safe-area-inset-top, 0px);
}
```

**面试要点：** CSS 变量 vs SCSS 变量的区别？

> CSS 自定义属性是运行时的（可被 JS 动态修改，支持继承，响应媒体查询），而 SCSS 变量是编译时的静态替换。CSS 变量天然支持主题切换（只需修改 `:root` 上的变量值）。

### 6.2 CSS 动画

```css
/* 消息出现动画 */
.message {
  animation: fadeIn 0.3s ease-in;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(10px); }
  to   { opacity: 1; transform: translateY(0); }
}

/* 加载指示器弹跳 */
.loading-dot {
  animation: bounce 1.4s infinite ease-in-out both;
}
.loading-dot:nth-child(1) { animation-delay: -0.32s; }
.loading-dot:nth-child(2) { animation-delay: -0.16s; }
```

**无障碍考虑：**
```css
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  .loading-dot { animation: none; opacity: 0.7; }
}
```

### 6.3 响应式布局

```css
/* 移动端适配 */
@media (max-width: 768px) {
  /* dvh 单位：dynamic viewport height，解决移动浏览器地址栏影响 vh 的问题 */
  .chat-container {
    height: calc(100dvh - 24px);
  }

  /* iOS 防止输入框自动缩放（font-size < 16px 会触发缩放） */
  .input-wrapper textarea {
    font-size: 16px;
  }

  /* iOS safe area 适配 */
  .input-container {
    padding-bottom: max(16px, var(--safe-area-bottom));
  }

  /* 移动端隐藏 Send 文字，只显示图标 */
  .send-button span { display: none; }
}
```

### 6.4 Flexbox 布局

```css
/* 聊天容器：纵向 flex，消息区域 flex:1 撑满剩余空间 */
.chat-container {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 48px);
}

.messages-container { flex: 1; overflow-y: auto; } /* 可滚动 */
.input-container { /* 固定在底部 */ }
```

---

## 7. 状态管理模式

本项目未使用 Redux/Zustand 等状态管理库，全部使用 React 内置 hooks，是面试时展示"懂得适度选型"的好例子。

### 7.1 表单状态内聚在组件内

```ts
// PawPrints.tsx — 多字段表单状态用单个对象管理
const [form, setForm] = useState({
  type: 'reflection' as PawPrintType,
  content: '',
  nickname: '',
})

// 局部更新（使用展开运算符保留其他字段）
setForm((f) => ({ ...f, content: e.target.value }))
```

### 7.2 派生状态（Derived State）— 避免冗余 useState

```ts
// 不需要额外 state，直接从 messages 派生
const showPrompts = messages.length === 1 && !isLoading
```

**面试要点：** 什么时候该用派生状态而不是新建 useState？

> 当一个值可以由已有 state/props 计算得出时，直接计算（同步），不要新建 state。多余的 state 会导致状态不同步的 bug（需要手动保持多个 state 一致）。

### 7.3 乐观更新（Optimistic Update）

```ts
// 提交 paw print 后，不等接口返回就直接更新 UI
setList((prev) => [data, ...prev])
```

---

## 8. 无障碍（Accessibility）

### 8.1 ARIA 属性

```tsx
{/* 装饰性元素用 aria-hidden 隐藏 */}
<div className="message-avatar" aria-hidden>
  <Bot size={20} />
</div>

{/* 弹窗使用语义化角色 */}
<div
  className="paw-modal"
  role="dialog"
  aria-labelledby="paw-modal-title"
  aria-modal="true"
>
  <h2 id="paw-modal-title">Leave a paw print</h2>
</div>

{/* 图标按钮必须有文字标签 */}
<button aria-label="Send message">
  <Send size={18} aria-hidden />
</button>
```

### 8.2 焦点样式

```css
/* 使用 :focus-visible 替代 :focus（仅键盘导航时显示轮廓） */
.send-button:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px rgba(107, 45, 60, 0.35);
}
```

### 8.3 外链安全

```tsx
<a {...props} target="_blank" rel="noopener noreferrer" />
// noopener：新页面无法通过 window.opener 访问原页面（防 tabnabbing 攻击）
// noreferrer：不发送 Referer 头
```

---

## 9. 性能优化手段

### 9.1 key 的正确使用

```tsx
// 用唯一 ID 而非 index 作为 key（当列表可增删时）
{list.map((item) => (
  <li key={item.id} className="paw-card">...</li>
))}

// 固定列表（不增删）用 index 也可
{messages.map((message, index) => (
  <div key={index} ...>
))}
```

### 9.2 条件渲染避免不必要的 DOM

```tsx
{/* 只在 open 为 true 时才渲染 Modal DOM */}
{open && (
  <div className="paw-modal-backdrop">...</div>
)}
```

### 9.3 useCallback 稳定依赖引用

（见 3.4 节）

### 9.4 流式更新 vs 等待完整响应

通过 Streaming，用户在 AI 生成第一个 token 时就开始看到内容，而不是等全部生成完毕。TTFB（Time to First Byte of useful content）大幅降低，感知性能更好。

### 9.5 next/font 零 CLS 字体加载

（见 2.4 节）

---

## 10. 第三方库使用

### 10.1 lucide-react — 图标库

```tsx
import { Bot, ChevronDown, Send, Sparkles, User } from 'lucide-react'

<Send size={18} strokeWidth={2.2} aria-hidden />
```

Tree-shakeable：只打包用到的图标，不引入整个图标库。

### 10.2 react-markdown + remark-gfm

```tsx
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

<ReactMarkdown
  remarkPlugins={[remarkGfm]}   // 支持 GitHub Flavored Markdown（表格、删除线等）
  components={{
    // 自定义组件覆盖：让所有链接在新标签页打开
    a: ({ node, ...props }) => (
      <a {...props} target="_blank" rel="noopener noreferrer" />
    ),
  }}
>
  {markdownContent}
</ReactMarkdown>
```

**面试要点：** `remarkPlugins` 是什么？

> Remark 是 Markdown 的 AST 处理管道，插件在解析阶段修改语法树。`remark-gfm` 扩展了标准 Markdown 语法，支持 GFM 的表格、任务列表、删除线、自动链接等特性。

### 10.3 @anthropic-ai/sdk + Streaming

```ts
const stream = anthropic.messages.stream({
  model: 'claude-sonnet-4-5-20250929',
  max_tokens: 1024,
  system: systemPrompt,
  messages: messages,
})

stream.on('text', (textDelta: string) => { /* 增量文本 */ })
stream.done().then(() => { /* 完成 */ })
```

### 10.4 @supabase/supabase-js

```ts
// 服务端单例模式（Singleton Pattern）
let _admin: SupabaseClient | null = null

export function getSupabaseAdmin(): SupabaseClient {
  if (!_admin) {
    _admin = createClient(url, key)
  }
  return _admin
}
```

---

## 11. 后端集成（Supabase + RAG）

### 11.1 RAG（Retrieval-Augmented Generation）流程

```
用户提问
  → OpenAI text-embedding-3-small 将问题向量化
  → 与知识库中预计算的 embeddings 做余弦相似度计算
  → 取 top-6 最相关片段
  → 拼入 Claude 的 system prompt 作为上下文
  → Claude 基于上下文回答
```

### 11.2 余弦相似度实现

```ts
function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0
  for (let i = 0; i < a.length; i++) {
    dot  += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}
```

### 11.3 知识库分块策略

```ts
// 按 Markdown 二级/三级标题分块（语义分割）
const sections = content.split(/(?=^#{2,3}\s)/m).filter(Boolean)
```

---

## 12. 深度技术细节

### 12.1 流式输出：为什么用 NDJSON 而不是 SSE/EventSource？

#### SSE（Server-Sent Events）方案

SSE 是浏览器原生的服务端推送协议，格式固定：

```
data: {"text": "hello"}\n\n
data: {"text": " world"}\n\n
data: [DONE]\n\n
```

客户端用 `EventSource` API 接收：

```ts
// SSE 客户端示例（本项目未使用此方案）
const es = new EventSource('/api/chat')
es.onmessage = (e) => {
  const data = JSON.parse(e.data)
  if (data.text) updateMessage(data.text)
}
```

**SSE 的限制：**
- `EventSource` 只支持 GET 请求，无法发送 POST body（无法传入 `message` 和 `history`）
- 不支持自定义请求头（鉴权 token 难以传递）

#### 本项目方案：NDJSON over Fetch

用 `fetch` POST 发送对话内容，响应体是 `ReadableStream`，每行是一个 JSON 对象（NDJSON）：

```
{"text":"Hi"}\n
{"text":" there"}\n
{"done":true}\n
```

```ts
const response = await fetch('/api/chat', {
  method: 'POST',
  body: JSON.stringify({ message, history }),
})
const reader = response.body?.getReader()  // 逐块读取流
```

**优点：**
- 支持 POST + 任意 body
- 复用 `fetch` 的标准鉴权/拦截机制
- 可手动控制 buffer 和解析逻辑

#### 两种方案对比

| 特性 | SSE / EventSource | NDJSON over Fetch（本项目） |
|---|---|---|
| 请求方式 | 仅 GET | 支持 POST |
| 发送 body | 不支持 | 支持 |
| 浏览器支持 | 原生，自动重连 | 需手动实现重连 |
| 协议复杂度 | 低（浏览器原生解析） | 略高（需手动 buffer） |
| 适用场景 | 纯推送、公开接口 | 需要传参的 AI 对话流 |

---

### 12.2 对话上下文管理

#### 状态存储

对话历史存储在组件 state 中，每轮交互都追加：

```ts
// ChatInterface.tsx
const [messages, setMessages] = useState<Message[]>([
  { role: 'assistant', content: WELCOME_MESSAGE }, // 初始欢迎消息
])

// 用户发送 → 立即追加到 UI
setMessages((prev) => [...prev, { role: 'user', content: userMessage }])

// AI 回复 → 先插入空消息占位，再通过 Streaming 实时更新内容
setMessages((prev) => [...prev, { role: 'assistant', content: '' }])
```

#### 历史记录发送到服务端

```ts
// 将当前完整历史随每次请求发送
const response = await fetch('/api/chat', {
  body: JSON.stringify({
    message: userMessage,  // 当前这条
    history: messages,     // 历史所有消息（含欢迎消息）
  }),
})
```

#### 服务端 Token 截断

为避免超出 Claude 的 context window 上限，服务端只取最近 10 条：

```ts
// app/api/chat/route.ts
const recentHistory = history.slice(-10)  // 防止 token 超限
for (const msg of recentHistory) {
  messages.push({ role: msg.role, content: msg.content })
}
// 再追加本轮用户消息
messages.push({ role: 'user', content: message })
```

#### 上下文管理的潜在问题与面试延伸

| 问题 | 当前方案 | 更健壮的方案 |
|---|---|---|
| 页面刷新后历史丢失 | 是（纯内存） | `localStorage` 或数据库持久化 |
| 多标签页不同步 | 是 | BroadcastChannel / 服务端存储 |
| Token 超限 | 截断最近 10 条（粗糙） | 按 token 数截断，保留摘要 |
| 并发请求 | `isLoading` 防重 | AbortController 取消上一次请求 |

---

### 12.3 TypeScript 类型保护（Type Guard）

#### 联合类型 + 字面量类型收窄

```ts
interface Message {
  role: 'user' | 'assistant'  // 字面量联合类型
  content: string
  summary?: string
  expanded?: boolean
}

// TypeScript 根据字面量值收窄类型
if (last?.role === 'assistant') {
  // 这里 TypeScript 知道 last 是 { role: 'assistant'; ... }
  next[next.length - 1] = { ...last, content: fullText }
}
```

#### instanceof 类型收窄

```ts
try {
  // ...
} catch (parseErr) {
  if (parseErr instanceof SyntaxError) continue  // 收窄为 SyntaxError
  throw parseErr  // 其余错误继续向上抛
}

// PawPrints.tsx 错误处理
setError(err instanceof Error ? err.message : 'Failed to submit.')
//                ↑ instanceof 收窄后才能安全访问 .message
```

#### 可选链（Optional Chaining）+ 空值合并

```ts
const reader = response.body?.getReader()  // body 可能为 null
if (!reader) throw new Error('No response body')

buffer = lines.pop() ?? ''  // pop() 返回 string | undefined，?? 提供默认值

messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
// current 可能为 null（组件未挂载时），?. 安全访问
```

#### 泛型约束确保类型安全

```ts
// useState 泛型：明确状态的形状，防止错误赋值
const [list, setList] = useState<PawPrint[]>([])
const [error, setError] = useState<string | null>(null)
const messagesEndRef = useRef<HTMLDivElement>(null)

// Record<K, V> 穷举检查：新增 PawPrintType 时，若未在此对象中处理，TS 报错
const TYPE_LABELS: Record<PawPrintType, string> = {
  reflection: 'Reflection',
  question: 'Question',
  topic_for_r2g: "Topic I'd like to see in R2G",
}
```

#### as 类型断言（谨慎使用）

```ts
// 解析外部数据时使用 as，明确告知 TS 数据形状
const data = JSON.parse(line) as { text?: string; done?: boolean; error?: string }

// 枚举值来自 select 元素时，需要断言为具体类型
setForm((f) => ({ ...f, type: e.target.value as PawPrintType }))
```

**面试要点：** `as` 和类型守卫（Type Guard）的区别？

> `as` 是强制断言，绕过编译器检查，不安全。类型守卫（`instanceof`、`typeof`、`in`、自定义 `is` 函数）是运行时检查，TypeScript 会真正收窄类型，更安全。在解析外部数据时应优先用 Zod/类型守卫验证，而不是盲目 `as`。

---

## 13. 高频面试问题 & 答题要点

### Q1：Server Component 和 Client Component 的区别？

| | Server Component | Client Component |
|---|---|---|
| 渲染位置 | 服务端 | 客户端（hydration） |
| 能否用 useState/useEffect | 否 | 是 |
| 能否直接访问数据库 | 是 | 否 |
| JS 是否发送到浏览器 | 否（只发送 HTML） | 是 |
| 标识方式 | 默认 | 文件顶部 `'use client'` |

本项目 `app/page.tsx` 是 Server Component，`ChatInterface.tsx` 和 `PawPrints.tsx` 是 Client Component（因为用到了 hooks 和浏览器事件）。

---

### Q2：React 中如何实现流式输出（打字机效果）？

1. 服务端用 `ReadableStream` + `TextEncoder` 逐块推送数据
2. 客户端用 `response.body.getReader()` 读取，`TextDecoder` 解码
3. 每读到一段文本，调用 `setState` 更新消息内容
4. 用 buffer 处理跨 chunk 的不完整 JSON 行

---

### Q3：为什么 setState 要用函数式更新而不是直接传值？

在异步回调（setTimeout、fetch 响应、流事件）中，闭包会捕获调用时的 state 快照（stale closure）。函数式更新 `setState(prev => ...)` 能拿到最新的 state，避免覆盖并发更新。

---

### Q4：useEffect 依赖数组的作用和陷阱？

- `[]`：只在 mount 时执行一次
- `[a, b]`：`a` 或 `b` 变化时执行
- 省略：每次渲染后都执行

**陷阱：**
- 遗漏依赖 → stale closure bug
- 对象/函数作为依赖 → 每次渲染都是新引用，导致无限循环 → 用 `useMemo`/`useCallback` 稳定引用

---

### Q5：CSS `env(safe-area-inset-*)` 是什么？

iOS 刘海屏（notch）和底部 Home Indicator 占用了屏幕边缘空间。`env(safe-area-inset-bottom)` 返回系统定义的安全区域内边距值，配合 `viewport-fit: cover` 可以让内容延伸到刘海区域，同时将 UI 元素放在安全区内。

---

### Q6：项目中如何处理表单提交的 loading 和 error 状态？

```ts
// PawPrints 表单的完整状态机模式
const [submitting, setSubmitting] = useState(false)
const [error, setError] = useState<string | null>(null)

const handleSubmit = async (e) => {
  e.preventDefault()
  if (!form.content.trim() || submitting) return  // 防抖：提交中不重复提交
  setSubmitting(true)
  setError(null)
  try {
    // ... fetch
  } catch (err) {
    setError(err instanceof Error ? err.message : 'Failed')
  } finally {
    setSubmitting(false)  // 无论成功失败都重置 loading
  }
}
```

---

### Q7：next/font 如何避免字体引起的 CLS？

1. 构建时下载字体并自托管，消除第三方请求
2. 使用 `size-adjust` 和 `ascent-override` 等 CSS 属性，让 fallback 字体（系统字体）的尺寸与目标字体接近
3. 配合 `font-display: swap` 和 CSS 变量，使字体加载前后的布局偏移几乎为零

---

*祝面试顺利！*

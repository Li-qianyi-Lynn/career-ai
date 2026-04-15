# Rise2gether AI Career Coach

An intelligent career coaching chatbot for the Rise2gether community, powered by Spring AI, Gemini 2.5 Flash, and a high-performance RAG pipeline.

## Tech Stack

### Backend (Java / Spring Boot)
- **Spring Boot 3.4.4** + **Spring AI 1.0.0-M6**
- **Gemini 3.0** (Vertex AI) + **Claude Sonnet 4** (Anthropic)，通过自研 **ChatClientRegistry** 实现多模型动态切换与统一管理
- **PostgreSQL + pgvector** — HNSW 索引 + 余弦距离，768 维向量空间，支持高效语义相似度检索
- **Vertex AI text-embedding-004** 嵌入模型，向量化索引 100 余份专业文档
- **Apache Tika** 文档解析 + **TokenTextSplitter** 智能分块（800 token / 100 overlap）
- **Spring Data JPA** 数据持久化
- **Entity-DTO-VO 三层数据模型** — 清晰分层架构，降低 AI 服务模块内部耦合度
- **WebFlux** 响应式流，支持 SSE 实时推送

### Frontend (React / Next.js)
- **Next.js 14.0.4**（App Router）+ **React 18** + **TypeScript 5**
- **SSE Streaming** 实时逐 token 流式响应
- **react-markdown** 渲染 AI 回复中的 Markdown 内容
- Custom CSS with Rise2gether brand design

## Architecture

```
career-chatbot/
├── backend/                          # Spring Boot API server (port 8080)
│   ├── src/main/java/com/r2g/careerchatbot/
│   │   ├── config/                   # AI, CORS, VectorStore config
│   │   ├── controller/               # REST controllers (Chat, PawPrints)
│   │   ├── service/                  # Business logic + ChatClientRegistry
│   │   ├── model/
│   │   │   ├── entity/               # JPA entities
│   │   │   ├── dto/                  # Request/transfer objects
│   │   │   └── vo/                   # View objects for API responses
│   │   └── repository/               # Spring Data JPA repositories
│   └── src/main/resources/
│       ├── knowledge-base/           # Markdown documents for RAG
│       └── prompts/                  # System prompt templates
├── frontend/                         # Next.js frontend (port 3000)
│   ├── components/                   # React components
│   └── app/                          # Next.js App Router pages
└── knowledge-base/                   # Original reference documents
```

## Key Features

### High-Performance RAG Pipeline
构建了完整的检索增强生成（RAG）流水线：文档自动加载 → Tika 解析 → TokenTextSplitter 智能分块 → Vertex AI Embedding 向量化 → pgvector 存储与 HNSW 索引。向量化索引 100 余份专业文档，利用 PostgreSQL 配合 pgvector 实现高效的向量相似度搜索（cosine distance），支持 top-K 检索与相似度阈值过滤。

### ChatClientRegistry 多模型管理
实现 ChatClientRegistry 模式，基于 `ConcurrentHashMap` 提供线程安全的模型注册表，支持 Gemini 2.5 Flash 及 Claude Sonnet 等多个大语言模型的动态切换与统一管理。客户端可按请求粒度选择模型，无需修改服务端代码即可扩展新的 LLM Provider。

### Entity-DTO-VO 三层数据模型
应用 Entity-DTO-VO 三层数据模型架构：Entity 层负责 JPA 持久化，DTO 层承载请求参数与校验逻辑，VO 层封装 API 响应视图。确保清晰的关注点分离，显著降低了 AI 服务模块内部的代码耦合度。

### SSE Streaming
基于 WebFlux 的 Server-Sent Events 实时流式推送，实现逐 token 输出，提升用户交互体验。

### Paw Prints
社区反思与问题分享功能，完整体现 Entity → DTO → VO 的数据流转。

## Quick Start

### Prerequisites

- Java 17+
- Maven 3.9+
- Node.js 18+
- PostgreSQL with pgvector extension (or Supabase)

### 1. Configure Environment

Create `backend/src/main/resources/application-local.yml`:

```yaml
spring:
  datasource:
    url: jdbc:postgresql://<your-supabase-host>:5432/postgres
    username: postgres
    password: <your-supabase-db-password>
  ai:
    vertex-ai:
      gemini:
        project-id: <your-gcp-project-id>
        location: us-central1
```

Or set environment variables:

```bash
export SUPABASE_DB_HOST=<host>
export SUPABASE_DB_PORT=5432
export SUPABASE_DB_NAME=postgres
export SUPABASE_DB_USER=postgres
export SUPABASE_DB_PASSWORD=<password>
export GCP_PROJECT_ID=<project-id>
```

### 2. Enable pgvector in Supabase

Run in the Supabase SQL Editor:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

### 3. Start the Backend

```bash
cd backend
mvn spring-boot:run
```

The server starts at `http://localhost:8080`. On first startup, documents from `knowledge-base/` are automatically chunked, embedded, and stored in pgvector.

### 4. Start the Frontend

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). API requests are proxied to the backend via Next.js rewrites.

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/chat` | Chat with AI coach (SSE streaming response) |
| GET | `/api/paw-prints` | List all paw prints |
| POST | `/api/paw-prints` | Create a new paw print |

## Adding Knowledge Base Documents

1. Add Markdown files to `backend/src/main/resources/knowledge-base/`
2. Restart the backend (documents are auto-ingested on startup)

## Adding New LLM Providers

Register additional models in `AiConfig.java`:

```java
@Bean
public ChatClientRegistry chatClientRegistry(
        ChatClient geminiChatClient,
        ChatClient claudeChatClient) {
    ChatClientRegistry registry = new ChatClientRegistry();
    registry.register("gemini", geminiChatClient);
    registry.register("claude", claudeChatClient);
    registry.setDefault("gemini");
    return registry;
}
```

Clients can specify the model per request via the `model` field in the chat request body.

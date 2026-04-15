package com.r2g.careerchatbot.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.document.Document;
import org.springframework.ai.reader.tika.TikaDocumentReader;
import org.springframework.ai.transformer.splitter.TokenTextSplitter;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Loads Markdown documents from the knowledge-base classpath directory,
 * splits them into chunks, generates embeddings, and stores them in pgvector.
 * Runs automatically on application startup.
 */
@Service
public class DocumentIngestionService {

    private static final Logger log = LoggerFactory.getLogger(DocumentIngestionService.class);

    private final VectorStore vectorStore;
    private final TokenTextSplitter textSplitter;

    @Value("${app.knowledge-base.path:classpath:knowledge-base/}")
    private String knowledgeBasePath;

    public DocumentIngestionService(VectorStore vectorStore, TokenTextSplitter textSplitter) {
        this.vectorStore = vectorStore;
        this.textSplitter = textSplitter;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void ingestDocuments() {
        try {
            List<Document> allDocuments = loadDocuments();
            if (allDocuments.isEmpty()) {
                log.warn("No documents found in knowledge base at {}", knowledgeBasePath);
                return;
            }

            List<Document> chunks = textSplitter.apply(allDocuments);
            log.info("Split {} documents into {} chunks", allDocuments.size(), chunks.size());

            vectorStore.add(chunks);
            log.info("Successfully ingested {} chunks into vector store", chunks.size());

        } catch (Exception e) {
            log.error("Failed to ingest knowledge base documents", e);
        }
    }

    private List<Document> loadDocuments() throws IOException {
        PathMatchingResourcePatternResolver resolver = new PathMatchingResourcePatternResolver();
        Resource[] resources = resolver.getResources(knowledgeBasePath + "*.md");

        List<Document> documents = new ArrayList<>();
        for (Resource resource : resources) {
            String filename = resource.getFilename();
            if (filename == null || filename.equals("README.md")) {
                continue;
            }

            log.info("Loading document: {}", filename);
            TikaDocumentReader reader = new TikaDocumentReader(resource);
            List<Document> docs = reader.get();

            for (Document doc : docs) {
                doc.getMetadata().putAll(Map.of(
                        "source", filename,
                        "type", "knowledge-base"
                ));
            }
            documents.addAll(docs);
        }

        log.info("Loaded {} documents from knowledge base", documents.size());
        return documents;
    }

    /**
     * Re-ingest all documents. Useful for manual refresh via admin endpoint.
     */
    public void reingest() {
        log.info("Re-ingesting knowledge base documents...");
        ingestDocuments();
    }
}

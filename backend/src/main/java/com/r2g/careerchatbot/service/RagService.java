package com.r2g.careerchatbot.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.document.Document;
import org.springframework.ai.vectorstore.SearchRequest;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Retrieval-Augmented Generation service.
 * Performs similarity search against pgvector and builds context for the LLM prompt.
 */
@Service
public class RagService {

    private static final Logger log = LoggerFactory.getLogger(RagService.class);

    private final VectorStore vectorStore;

    @Value("${app.rag.top-k:6}")
    private int topK;

    @Value("${app.rag.similarity-threshold:0.7}")
    private double similarityThreshold;

    public RagService(VectorStore vectorStore) {
        this.vectorStore = vectorStore;
    }

    /**
     * Retrieve the most relevant document chunks for a user query.
     */
    public List<Document> retrieve(String query) {
        SearchRequest request = SearchRequest.builder()
                .query(query)
                .topK(topK)
                .similarityThreshold(similarityThreshold)
                .build();

        List<Document> results = vectorStore.similaritySearch(request);
        log.info("RAG retrieved {} chunks for query (topK={}, threshold={})",
                results.size(), topK, similarityThreshold);
        return results;
    }

    /**
     * Build a context string from retrieved documents, grouped by source file.
     */
    public String buildContext(List<Document> documents) {
        if (documents == null || documents.isEmpty()) {
            return "";
        }

        Map<String, List<Document>> bySource = documents.stream()
                .collect(Collectors.groupingBy(
                        doc -> doc.getMetadata().getOrDefault("source", "unknown").toString()
                ));

        StringBuilder context = new StringBuilder();
        for (Map.Entry<String, List<Document>> entry : bySource.entrySet()) {
            context.append("\n\n## ").append(entry.getKey()).append("\n");
            for (Document doc : entry.getValue()) {
                context.append(doc.getText()).append("\n\n");
            }
        }
        return context.toString();
    }

    /**
     * Convenience method: retrieve and build context in one call.
     */
    public String retrieveContext(String query) {
        List<Document> docs = retrieve(query);
        return buildContext(docs);
    }
}

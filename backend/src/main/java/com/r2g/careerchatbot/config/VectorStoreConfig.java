package com.r2g.careerchatbot.config;

import org.springframework.ai.transformer.splitter.TokenTextSplitter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Supplementary vector store configuration.
 * PgVectorStore itself is auto-configured by spring-ai-pgvector-store-spring-boot-starter
 * via application.yml properties.
 */
@Configuration
public class VectorStoreConfig {

    @Bean
    public TokenTextSplitter tokenTextSplitter() {
        return new TokenTextSplitter(800, 100, 5, 10000, true);
    }
}

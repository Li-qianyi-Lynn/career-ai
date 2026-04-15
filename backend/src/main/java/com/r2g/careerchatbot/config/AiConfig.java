package com.r2g.careerchatbot.config;

import com.r2g.careerchatbot.service.ChatClientRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.anthropic.AnthropicChatModel;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class AiConfig {

    private static final Logger log = LoggerFactory.getLogger(AiConfig.class);

    @Value("${app.default-model:claude}")
    private String defaultModel;

    @Bean
    public ChatClient geminiChatClient(
            @Qualifier("vertexAiGeminiChat") ChatModel geminiModel) {
        return ChatClient.builder(geminiModel).build();
    }

    @Bean
    public ChatClient claudeChatClient(AnthropicChatModel anthropicModel) {
        return ChatClient.builder(anthropicModel).build();
    }

    @Bean
    public ChatClientRegistry chatClientRegistry(
            @Qualifier("geminiChatClient") ChatClient geminiChatClient,
            @Qualifier("claudeChatClient") ChatClient claudeChatClient) {
        ChatClientRegistry registry = new ChatClientRegistry();
        registry.register("gemini", geminiChatClient);
        registry.register("claude", claudeChatClient);
        registry.setDefault(defaultModel);
        log.info("ChatClientRegistry initialized with models: {}, default: {}",
                registry.listModels(), defaultModel);
        return registry;
    }
}

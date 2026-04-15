package com.r2g.careerchatbot.service;

import com.r2g.careerchatbot.model.dto.ChatMessageDTO;
import com.r2g.careerchatbot.model.dto.ChatRequestDTO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.chat.prompt.SystemPromptTemplate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Orchestrates the chat flow: RAG context retrieval -> prompt assembly -> LLM streaming.
 */
@Service
public class ChatService {

    private static final Logger log = LoggerFactory.getLogger(ChatService.class);
    private static final int MAX_HISTORY_MESSAGES = 10;

    private final ChatClientRegistry chatClientRegistry;
    private final RagService ragService;

    @Value("classpath:prompts/system-prompt.st")
    private Resource systemPromptResource;

    public ChatService(ChatClientRegistry chatClientRegistry, RagService ragService) {
        this.chatClientRegistry = chatClientRegistry;
        this.ragService = ragService;
    }

    /**
     * Stream chat response as a Flux of text deltas.
     */
    public Flux<String> streamChat(ChatRequestDTO request) {
        String context = ragService.retrieveContext(request.getMessage());
        log.info("RAG context length: {} chars", context.length());

        SystemPromptTemplate systemPromptTemplate = new SystemPromptTemplate(systemPromptResource);
        Message systemMessage = systemPromptTemplate.createMessage(Map.of("context", context));

        List<Message> messages = new ArrayList<>();
        messages.add(systemMessage);

        if (request.getHistory() != null && !request.getHistory().isEmpty()) {
            List<ChatMessageDTO> recentHistory = request.getHistory();
            if (recentHistory.size() > MAX_HISTORY_MESSAGES) {
                recentHistory = recentHistory.subList(
                        recentHistory.size() - MAX_HISTORY_MESSAGES, recentHistory.size());
            }
            for (ChatMessageDTO msg : recentHistory) {
                if ("user".equals(msg.getRole())) {
                    messages.add(new UserMessage(msg.getContent()));
                } else if ("assistant".equals(msg.getRole())) {
                    messages.add(new AssistantMessage(msg.getContent()));
                }
            }
        }

        messages.add(new UserMessage(request.getMessage()));

        Prompt prompt = new Prompt(messages);

        ChatClient chatClient = chatClientRegistry.getClient(request.getModel());
        log.info("Using model: {}", request.getModel() != null
                ? request.getModel() : chatClientRegistry.getDefaultModelName());

        return chatClient.prompt(prompt)
                .stream()
                .content();
    }
}

package com.r2g.careerchatbot.controller;

import com.r2g.careerchatbot.model.dto.ChatRequestDTO;
import com.r2g.careerchatbot.model.vo.ChatResponseVO;
import com.r2g.careerchatbot.service.ChatService;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.web.bind.annotation.*;
import reactor.core.publisher.Flux;

/**
 * REST controller for the chat API.
 * Streams LLM responses as Server-Sent Events (SSE) for real-time display.
 */
@RestController
@RequestMapping("/api/chat")
public class ChatController {

    private static final Logger log = LoggerFactory.getLogger(ChatController.class);

    private final ChatService chatService;

    public ChatController(ChatService chatService) {
        this.chatService = chatService;
    }

    @PostMapping(produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public Flux<ServerSentEvent<ChatResponseVO>> chat(@Valid @RequestBody ChatRequestDTO request) {
        log.info("Chat request received: {} chars", request.getMessage().length());

        return chatService.streamChat(request)
                .map(text -> ServerSentEvent.<ChatResponseVO>builder()
                        .data(ChatResponseVO.text(text))
                        .build())
                .concatWith(Flux.just(
                        ServerSentEvent.<ChatResponseVO>builder()
                                .data(ChatResponseVO.done())
                                .build()))
                .onErrorResume(e -> {
                    log.error("Chat streaming error", e);
                    return Flux.just(
                            ServerSentEvent.<ChatResponseVO>builder()
                                    .data(ChatResponseVO.error(e.getMessage()))
                                    .build());
                });
    }
}

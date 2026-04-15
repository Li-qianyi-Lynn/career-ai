package com.r2g.careerchatbot.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Registry that manages multiple ChatClient instances for different LLM providers.
 * Supports dynamic registration, lookup, and default model switching at runtime.
 */
@Component
public class ChatClientRegistry {

    private static final Logger log = LoggerFactory.getLogger(ChatClientRegistry.class);

    private final Map<String, ChatClient> clients = new ConcurrentHashMap<>();
    private volatile String defaultModelName;

    public void register(String modelName, ChatClient client) {
        clients.put(modelName.toLowerCase(), client);
        log.info("Registered ChatClient: {}", modelName);
    }

    public ChatClient getClient(String modelName) {
        if (modelName == null || modelName.isBlank()) {
            return getDefault();
        }
        ChatClient client = clients.get(modelName.toLowerCase());
        if (client == null) {
            throw new IllegalArgumentException("Unknown model: " + modelName
                    + ". Available: " + listModels());
        }
        return client;
    }

    public ChatClient getDefault() {
        if (defaultModelName == null) {
            throw new IllegalStateException("No default model configured");
        }
        return getClient(defaultModelName);
    }

    public void setDefault(String modelName) {
        if (!clients.containsKey(modelName.toLowerCase())) {
            throw new IllegalArgumentException("Cannot set default to unregistered model: " + modelName);
        }
        this.defaultModelName = modelName.toLowerCase();
        log.info("Default model set to: {}", this.defaultModelName);
    }

    public String getDefaultModelName() {
        return defaultModelName;
    }

    public Set<String> listModels() {
        return Set.copyOf(clients.keySet());
    }

    public boolean hasModel(String modelName) {
        return modelName != null && clients.containsKey(modelName.toLowerCase());
    }
}

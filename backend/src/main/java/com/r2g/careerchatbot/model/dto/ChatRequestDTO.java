package com.r2g.careerchatbot.model.dto;

import jakarta.validation.constraints.NotBlank;
import java.util.List;

public class ChatRequestDTO {

    @NotBlank(message = "Message must not be blank")
    private String message;

    private List<ChatMessageDTO> history;

    /** Optional: specify which LLM model to use (e.g. "gemini", "claude") */
    private String model;

    public String getMessage() { return message; }
    public void setMessage(String message) { this.message = message; }

    public List<ChatMessageDTO> getHistory() { return history; }
    public void setHistory(List<ChatMessageDTO> history) { this.history = history; }

    public String getModel() { return model; }
    public void setModel(String model) { this.model = model; }
}

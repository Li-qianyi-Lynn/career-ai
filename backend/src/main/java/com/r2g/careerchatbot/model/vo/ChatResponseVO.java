package com.r2g.careerchatbot.model.vo;

public class ChatResponseVO {

    private String text;
    private boolean done;
    private String error;

    private ChatResponseVO() {}

    public static ChatResponseVO text(String text) {
        ChatResponseVO vo = new ChatResponseVO();
        vo.text = text;
        return vo;
    }

    public static ChatResponseVO done() {
        ChatResponseVO vo = new ChatResponseVO();
        vo.done = true;
        return vo;
    }

    public static ChatResponseVO error(String error) {
        ChatResponseVO vo = new ChatResponseVO();
        vo.error = error;
        return vo;
    }

    public String getText() { return text; }
    public boolean isDone() { return done; }
    public String getError() { return error; }
}

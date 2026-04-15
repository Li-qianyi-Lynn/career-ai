package com.r2g.careerchatbot.model.vo;

import com.r2g.careerchatbot.model.entity.PawPrintEntity;
import java.time.Instant;
import java.util.UUID;

public class PawPrintVO {

    private UUID id;
    private String type;
    private String content;
    private String nickname;
    private Instant createdAt;

    public static PawPrintVO fromEntity(PawPrintEntity entity) {
        PawPrintVO vo = new PawPrintVO();
        vo.id = entity.getId();
        vo.type = entity.getType();
        vo.content = entity.getContent();
        vo.nickname = entity.getNickname();
        vo.createdAt = entity.getCreatedAt();
        return vo;
    }

    public UUID getId() { return id; }
    public String getType() { return type; }
    public String getContent() { return content; }
    public String getNickname() { return nickname; }
    public Instant getCreatedAt() { return createdAt; }
}

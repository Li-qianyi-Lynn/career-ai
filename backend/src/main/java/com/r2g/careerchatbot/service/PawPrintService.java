package com.r2g.careerchatbot.service;

import com.r2g.careerchatbot.model.dto.PawPrintCreateDTO;
import com.r2g.careerchatbot.model.entity.PawPrintEntity;
import com.r2g.careerchatbot.model.vo.PawPrintVO;
import com.r2g.careerchatbot.repository.PawPrintRepository;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Set;

@Service
public class PawPrintService {

    private static final Set<String> VALID_TYPES = Set.of("reflection", "question", "topic_for_r2g");

    private final PawPrintRepository repository;

    public PawPrintService(PawPrintRepository repository) {
        this.repository = repository;
    }

    public List<PawPrintVO> listAll() {
        return repository.findAllByOrderByCreatedAtDesc()
                .stream()
                .map(PawPrintVO::fromEntity)
                .toList();
    }

    public PawPrintVO create(PawPrintCreateDTO dto) {
        if (!VALID_TYPES.contains(dto.getType())) {
            throw new IllegalArgumentException("Invalid paw print type: " + dto.getType()
                    + ". Must be one of: " + VALID_TYPES);
        }

        PawPrintEntity entity = new PawPrintEntity();
        entity.setType(dto.getType());
        entity.setContent(dto.getContent().trim().substring(0, Math.min(dto.getContent().trim().length(), 2000)));
        entity.setNickname(
                dto.getNickname() != null && !dto.getNickname().isBlank()
                        ? dto.getNickname().trim().substring(0, Math.min(dto.getNickname().trim().length(), 32))
                        : null
        );

        PawPrintEntity saved = repository.save(entity);
        return PawPrintVO.fromEntity(saved);
    }
}

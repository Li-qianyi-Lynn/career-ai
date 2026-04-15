package com.r2g.careerchatbot.controller;

import com.r2g.careerchatbot.model.dto.PawPrintCreateDTO;
import com.r2g.careerchatbot.model.vo.PawPrintVO;
import com.r2g.careerchatbot.service.PawPrintService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/paw-prints")
public class PawPrintController {

    private final PawPrintService pawPrintService;

    public PawPrintController(PawPrintService pawPrintService) {
        this.pawPrintService = pawPrintService;
    }

    @GetMapping
    public List<PawPrintVO> list() {
        return pawPrintService.listAll();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PawPrintVO create(@Valid @RequestBody PawPrintCreateDTO dto) {
        return pawPrintService.create(dto);
    }
}

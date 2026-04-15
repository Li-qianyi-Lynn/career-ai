package com.r2g.careerchatbot.repository;

import com.r2g.careerchatbot.model.entity.PawPrintEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface PawPrintRepository extends JpaRepository<PawPrintEntity, UUID> {

    List<PawPrintEntity> findAllByOrderByCreatedAtDesc();
}

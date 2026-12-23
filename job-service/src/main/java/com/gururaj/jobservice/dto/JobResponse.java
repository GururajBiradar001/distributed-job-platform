package com.gururaj.jobservice.dto;

import com.gururaj.jobservice.entity.JobStatus;

import java.time.LocalDateTime;
import java.util.UUID;

public record JobResponse(
        UUID id,
        String type,
        String payload,
        JobStatus status,
        String idempotencyKey,
        Integer priority,
        Integer attempts,
        Integer maxAttempts,
        boolean dispatched,
        String workerId,
        LocalDateTime leaseExpiresAt,
        LocalDateTime scheduledAt,
        LocalDateTime nextRetryAt,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
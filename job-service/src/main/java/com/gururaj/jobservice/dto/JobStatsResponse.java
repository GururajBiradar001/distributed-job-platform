package com.gururaj.jobservice.dto;

import java.util.Map;

public record JobStatsResponse(
        long total,
        long maxQueued,
        Map<String, Long> counts
) {
}

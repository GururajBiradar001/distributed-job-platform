package com.gururaj.workerservice.consumer;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gururaj.workerservice.client.JobClaimClient;
import com.gururaj.workerservice.executor.JobExecutor;
import com.gururaj.workerservice.executor.JobExecutorRegistry;
import com.gururaj.workerservice.heartbeat.LeaseHeartbeat;

import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class JobEventConsumerTest {

    @Test
    void shouldReportFailureWhenExecutorThrowsException() throws Exception {

        // Arrange: Create mock dependencies
        JobExecutorRegistry executorRegistry =
                mock(JobExecutorRegistry.class);

        JobClaimClient jobClaimClient =
                mock(JobClaimClient.class);

        LeaseHeartbeat leaseHeartbeat =
                mock(LeaseHeartbeat.class);

        JobExecutor executor =
                mock(JobExecutor.class);

        ObjectMapper objectMapper = new ObjectMapper();

        UUID jobId = UUID.randomUUID();

        String message = """
                {
                    "jobId": "%s",
                    "type": "REPORT_GENERATION",
                    "payload": "{}",
                    "attempts": 0,
                    "maxAttempts": 3
                }
                """.formatted(jobId);

        // Arrange: Define mock behavior
        when(jobClaimClient.claimJob(jobId))
                .thenReturn(true);

        when(executorRegistry.getExecutor("REPORT_GENERATION"))
                .thenReturn(executor);

        when(jobClaimClient.markJobFailed(jobId))
                .thenReturn(true);

        doThrow(new RuntimeException("Simulated executor failure"))
                .when(executor)
                .execute(any());

        JobEventConsumer consumer = new JobEventConsumer(
                objectMapper,
                executorRegistry,
                jobClaimClient,
                leaseHeartbeat
        );

        // Act: Process a failing job event
        assertThrows(
                RuntimeException.class,
                () -> consumer.consume(message)
        );

        // Assert: Verify failure was reported
        verify(jobClaimClient).markJobFailed(jobId);

        // Assert: Verify heartbeat was stopped
        verify(leaseHeartbeat).stop(jobId);
    }
}
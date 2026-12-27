package com.gururaj.jobservice.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gururaj.jobservice.entity.Job;
import com.gururaj.jobservice.entity.JobStatus;
import com.gururaj.jobservice.repository.JobRepository;
import com.gururaj.jobservice.repository.InboxEventRepository;
import com.gururaj.jobservice.repository.OutboxEventRepository;
import com.gururaj.jobservice.publisher.DeadLetterPublisher;
import com.gururaj.jobservice.observability.JobMetrics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class JobServiceFailureTest {

    private JobRepository jobRepository;
    private RetryPolicy retryPolicy;
    private DeadLetterPublisher deadLetterPublisher;
    private JobMetrics jobMetrics;

    private JobService jobService;

    @BeforeEach
    void setUp() {

        jobRepository = mock(JobRepository.class);
        retryPolicy = mock(RetryPolicy.class);
        deadLetterPublisher = mock(DeadLetterPublisher.class);
        jobMetrics = mock(JobMetrics.class);

        jobService = new JobService(
                jobRepository,
                retryPolicy,
                mock(InboxEventRepository.class),
                mock(OutboxEventRepository.class),
                new ObjectMapper(),
                deadLetterPublisher,
                jobMetrics
        );
    }

    @Test
    void shouldScheduleRetryAfterFailure() {

        UUID jobId = UUID.randomUUID();
        String workerId = "worker-1";

        Job job = new Job();
        job.setId(jobId);
        job.setStatus(JobStatus.RUNNING);
        job.setWorkerId(workerId);
        job.setAttempts(0);
        job.setMaxAttempts(3);

        when(jobRepository.findById(jobId))
                .thenReturn(Optional.of(job));

        when(retryPolicy.calculateDelay(1))
                .thenReturn(2L);

        boolean result = jobService.markJobFailed(jobId, workerId);

        assertTrue(result);
        assertEquals(JobStatus.RETRYING, job.getStatus());
        assertEquals(1, job.getAttempts());
        assertNull(job.getWorkerId());
        assertNull(job.getLeaseExpiresAt());
        assertNotNull(job.getNextRetryAt());

        verify(jobRepository).save(job);
        verify(jobMetrics).jobFailed();
        verifyNoInteractions(deadLetterPublisher);
    }

    @Test
    void shouldMoveJobToDeadAfterMaximumAttempts() {

        UUID jobId = UUID.randomUUID();
        String workerId = "worker-1";

        Job job = new Job();
        job.setId(jobId);
        job.setStatus(JobStatus.RUNNING);
        job.setWorkerId(workerId);
        job.setAttempts(2);
        job.setMaxAttempts(3);

        when(jobRepository.findById(jobId))
                .thenReturn(Optional.of(job));

        boolean result = jobService.markJobFailed(jobId, workerId);

        assertTrue(result);
        assertEquals(JobStatus.DEAD, job.getStatus());
        assertEquals(3, job.getAttempts());
        assertNull(job.getWorkerId());
        assertNull(job.getNextRetryAt());

        verify(jobRepository).save(job);
        verify(jobMetrics).jobFailed();
        verify(jobMetrics).jobDead();

        verify(deadLetterPublisher).publish(
                job,
                "Maximum retry attempts exceeded"
        );

        verifyNoInteractions(retryPolicy);
    }
}
package com.gururaj.jobservice.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertTrue;

class RetryPolicyTest {

    private final RetryPolicy retryPolicy = new RetryPolicy();

    @Test
    void firstAttemptShouldHaveDelayBetween2And3Seconds() {
        long delay = retryPolicy.calculateDelay(1);

        assertTrue(delay >= 2 && delay <= 3);
    }

    @Test
    void secondAttemptShouldHaveDelayBetween4And5Seconds() {
        long delay = retryPolicy.calculateDelay(2);

        assertTrue(delay >= 4 && delay <= 5);
    }

    @Test
    void thirdAttemptShouldHaveDelayBetween8And9Seconds() {
        long delay = retryPolicy.calculateDelay(3);

        assertTrue(delay >= 8 && delay <= 9);
    }

    @Test
    void delayShouldBeCappedAt60SecondsPlusJitter() {
        long delay = retryPolicy.calculateDelay(6);

        assertTrue(delay >= 60 && delay <= 61);
    }
}
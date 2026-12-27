# Distributed Job Orchestration Platform

![Java 21](https://img.shields.io/badge/Java-21%20LTS-ED8B00?logo=openjdk&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.4.2-6DB33F?logo=springboot&logoColor=white)
![Apache Kafka](https://img.shields.io/badge/Apache%20Kafka-KRaft-231F20?logo=apachekafka&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

An enterprise-grade, event-driven distributed task orchestration engine designed to reliably schedule, dispatch, and execute asynchronous background workloads across independent worker clusters.

---

## Demo & Job Dashboard

Once the stack is running (see [Quickstart](#quickstart-run-locally-in-1-command)), open **`http://localhost:8081`** to view the job dashboard.

* **Happy Path (`COMPLETED`):** Submit a `REPORT_GENERATION` job. It transitions from `QUEUED` → `RUNNING` → `COMPLETED` in roughly one minute (the executor simulates 60 seconds of work).
* **Retry & Dead-Letter (`DEAD`):** Submit a job with `{"simulateFailure":true}` and `maxAttempts: 3`. It retries with backoff and moves to `DEAD` once attempts are exhausted.

![JobFlow Dashboard](docs/dashboard.png.png)
![JobFlow Console](docs/dashboard.png1.png)
![JobFlow Console Overview](docs/dashboard.png2.jpg)
![JobFlow Idempotency Replay](docs/dashboard.png3.jpg)
![JobFlow Job Inspector](docs/dashboard.png4.jpg)

---

## CI/CD & Load Testing

* **CI/CD Pipeline:** GitHub Actions builds and tests both services on every push. Pushes to `main` publish container images to the GitHub Container Registry (GHCR).
* **Load Testing (`k6`):** Running `load.js` locally against Docker with **10 virtual users** and **180 total requests** (including **90 repeated requests**) produced **zero duplicate jobs** and a **p95 latency of 164.63 ms**.
* **Production Compose:** `docker-compose.prod.yml` adds a **Caddy** reverse proxy that blocks internal endpoints and requires `DB_PASSWORD` in a `.env` file.

---

## System Architecture

```text
  [Client]
     │
     │ HTTP POST /jobs (Idempotency-Key)
     ▼
┌────────────────────────────────────────────────────────┐
│                      Job Service                       │
│  - REST API & Idempotency Key deduplication            │
│  - PostgreSQL: Jobs, OutboxEvents, InboxEvents         │
│  - PriorityJobDispatcher (pg_advisory_xact_lock)       │
│  - OutboxPublisher (@Scheduled polling)                │
└────────────┬─────────────────────────────▲─────────────┘
             │ (job-events)                │ (job-results)
             ▼                             │
      [Kafka Broker]                 [Kafka Broker]
             │                             │
             ▼                             │
┌──────────────────────────────────────────┴─────────────┐
│                     Worker Service                     │
│  - JobEventConsumer (claims job via HTTP handshake)    │
│  - LeaseHeartbeat (background lease renewal)           │
│  - JobExecutorRegistry (Strategy: ReportGeneration...) │
│  - JobResultPublisher (publishes completion)           │
└────────────────────────────────────────────────────────┘
```

---

## Design Decisions & Trade-offs

### Transactional Outbox vs. Direct Kafka Publish
Writing a job to PostgreSQL and publishing an event to Kafka span two systems and cannot commit atomically. A crash between them can lose events or leave database and broker state out of sync. Persisting outbox rows inside the same database transaction as the job guarantees atomic recording, while a poller publishes them to Kafka.
* **Trade-off:** Delivery is at-least-once (duplicates are possible, and events wait up to one polling interval). An `InboxEvents` table on the consumer side makes duplicate deliveries idempotent.

### PostgreSQL Advisory Locks vs. Redis or ZooKeeper
Because PostgreSQL is already the system of record for job state, using `pg_advisory_xact_lock` avoids adding another distributed coordination dependency and automatically releases locks when the transaction ends—even on crashes.
* **Trade-off:** Coordination throughput is bounded by what a single PostgreSQL instance can sustain.

### Leases with Heartbeats vs. Fixed Timeouts
A static timeout cannot distinguish a long-running healthy job from a crashed worker. Renewing leases via background heartbeats keeps slow jobs alive while allowing expired leases from dead workers to be safely re-queued.

---

## Known Limitations

* **Polling Outbox:** `@Scheduled` polling introduces a small publish delay; change-data-capture (e.g., Debezium) would reduce latency.
* **Single Kafka Broker (Local):** The local setup runs a single broker without multi-broker fault tolerance.
* **HTTP Claim Handshake:** Workers claiming jobs over HTTP to the Job Service can become a bottleneck at very high concurrency.

---

## Quickstart: Run Locally in 1 Command

**Prerequisites:** Docker & Docker Compose

```bash
git clone https://github.com/GururajBiradar001/distributed-job-platform.git
cd distributed-job-platform

# Build and start PostgreSQL, Kafka, Job Service, and Worker Service
docker compose up --build
```

Verify service health:
* **Job Service Health:** `http://localhost:8081/actuator/health`
* **Worker Service Health:** `http://localhost:8082/actuator/health`

---

## API Reference

### 1. Submit a Job

```bash
curl -X POST http://localhost:8081/jobs \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: demo-job-001" \
  -d '{
    "type": "REPORT_GENERATION",
    "payload": "q1_earnings_report",
    "priority": 10,
    "maxAttempts": 3
  }'
```

**Response (`201 Created`):**

```json
{
  "id": "d1a31ca6-7958-4f30-9544-2ac85f9606dc",
  "type": "REPORT_GENERATION",
  "payload": "q1_earnings_report",
  "status": "QUEUED",
  "priority": 10,
  "attempts": 0,
  "maxAttempts": 3,
  "createdAt": "2026-11-14T05:36:11.049Z",
  "updatedAt": "2026-11-14T05:36:11.049Z"
}
```

### 2. Query Job Status

```bash
curl http://localhost:8081/jobs/d1a31ca6-7958-4f30-9544-2ac85f9606dc
```

**Response (`200 OK`):**

```json
{
  "id": "d1a31ca6-7958-4f30-9544-2ac85f9606dc",
  "type": "REPORT_GENERATION",
  "payload": "q1_earnings_report",
  "status": "COMPLETED",
  "priority": 10,
  "attempts": 0,
  "maxAttempts": 3
}
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Language** | Java 21 (LTS) |
| **Framework** | Spring Boot 3.4.2 (Spring Web, Spring Data JPA, Spring Kafka) |
| **Message Broker** | Apache Kafka (KRaft mode) |
| **Database** | PostgreSQL 16 |
| **Observability** | Micrometer, Prometheus, Spring Boot Actuator |
| **Containers** | Docker & Docker Compose |

## Author

**Gururaj Biradar**


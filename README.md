# Distributed Job Orchestration Platform

![Java](https://img.shields.io/badge/Java-21-ED8B00?style=for-the-badge&logo=openjdk&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Spring_Boot-3.4.2-6DB33F?style=for-the-badge&logo=springboot&logoColor=white)
![Apache Kafka](https://img.shields.io/badge/Apache_Kafka-3.x-231F20?style=for-the-badge&logo=apachekafka&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Enabled-2496ED?style=for-the-badge&logo=docker&logoColor=white)

An enterprise-grade, event-driven distributed task orchestration engine designed to reliably schedule, dispatch, and execute asynchronous background workloads across independent worker clusters.

---

## 🏛️ System Architecture

```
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

## 🧠 Design Decisions & Trade-offs

**Why a Transactional Outbox instead of publishing to Kafka directly?**
Saving a job to PostgreSQL and sending an event to Kafka are two separate systems, so they can't commit atomically. A crash between the two would either lose the event or leave the database and Kafka disagreeing. The outbox writes the event in the *same* database transaction as the job, and a poller publishes it afterwards.
*Trade-off:* delivery becomes at-least-once, so duplicates are possible, and events wait up to one polling interval before publishing. The Inbox table on the consuming side makes duplicates harmless.

**Why PostgreSQL advisory locks instead of Redis or ZooKeeper?**
PostgreSQL is already required for job state, so locking there avoids running another system. `pg_advisory_xact_lock` is released automatically when the transaction ends, even if the service crashes, so a stale lock can't block dispatching forever.
*Trade-off:* the database becomes the coordination point, so this scales only as far as a single PostgreSQL instance can handle.

**Why leases with heartbeats instead of a fixed timeout?**
A fixed timeout can't tell a slow job from a dead worker. A lease that the worker keeps renewing lets long jobs run safely, while a dead worker's lease expires and its job is re-queued.

## ⚠️ Known Limitations
- The outbox is read by polling (`@Scheduled`). Change-data-capture such as Debezium would remove the polling delay.
- Local setup uses a single Kafka broker, so there is no broker-level fault tolerance in the demo.
- Workers claim jobs over HTTP to the job service, which makes the job service a throughput bottleneck at high scale.

---

## 🚀 Quickstart: Run Locally in 1 Command

Prerequisites: **Docker** & **Docker Compose**.

```bash
git clone https://github.com/GururajBiradar001/distributed-job-platform.git
cd distributed-job-platform

# Build and start PostgreSQL, Kafka, Job Service, and Worker Service
docker compose up --build
```

Verify services:
* **Job Service Health**: `http://localhost:8081/actuator/health`
* **Worker Service Health**: `http://localhost:8082/actuator/health`

---

## 📡 API Reference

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

**Response (201 Created):**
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

**Response:**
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

## 🛠️ Tech Stack

* **Language**: Java 21 (LTS)
* **Framework**: Spring Boot 3.4.2 (Spring Web, Spring Data JPA, Spring Kafka)
* **Message Broker**: Apache Kafka (KRaft mode)
* **Database**: PostgreSQL 16
* **Observability**: Micrometer, Prometheus, Spring Boot Actuator
* **Containers**: Docker & Docker Compose

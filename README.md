# Distributed Job Platform

A distributed job processing system built with Java and Spring Boot. It accepts jobs through an API, publishes job events through Apache Kafka, and processes them asynchronously using independent worker services.

The project demonstrates backend engineering concepts such as event-driven communication, reliable event publishing, idempotency, retries, worker leases, heartbeats, and concurrent job execution.

## Dashboard

The dashboard gives a visual overview of submitted jobs and their execution lifecycle.

> **Image filenames:** The screenshots in the supplied `docs` folder currently appear as `dashboard.png`, `dashboard.png1`, `dashboard.png2`, `dashboard.png3`, and `dashboard.png4`. Rename them as shown below so GitHub recognizes every file as a PNG image.

| Current filename | Rename to |
|---|---|
| `dashboard.png` | `dashboard.png` |
| `dashboard.png1` | `dashboard-2.png` |
| `dashboard.png2` | `dashboard-3.png` |
| `dashboard.png3` | `dashboard-4.png` |
| `dashboard.png4` | `dashboard-5.png` |

### Dashboard overview

![Dashboard overview](docs/dashboard.png)

### Job processing views

![Job processing view 2](docs/dashboard-2.png)

![Job processing view 3](docs/dashboard-3.png)

![Job processing view 4](docs/dashboard-4.png)

![Job processing view 5](docs/dashboard-5.png)

## Architecture

The platform separates job submission and job execution into independent services:

- **Job Service** — exposes the job API, stores job state, and coordinates job lifecycle updates.
- **Worker Service** — consumes available work and executes jobs asynchronously.
- **Apache Kafka** — carries job and result events between services.
- **PostgreSQL** — persists service data.
- **Docker** — runs the supporting infrastructure and services in containers.

The system uses event-driven communication so that job submission and job execution are decoupled.

## Key Features

- Asynchronous job submission and execution.
- Event-driven communication using Apache Kafka.
- Idempotency support to help prevent duplicate job creation.
- Transactional outbox pattern for reliable event publishing.
- Retry handling and dead-letter event handling.
- Worker identification, leases, and heartbeats.
- Priority-aware job dispatching.
- Separate services with independently managed responsibilities.
- Containerized local development environment.

## Technology Stack

| Area | Technologies |
|---|---|
| Language | Java |
| Backend | Spring Boot |
| Messaging | Apache Kafka |
| Database | PostgreSQL |
| Persistence | Spring Data JPA / Hibernate |
| Containerization | Docker, Docker Compose |
| Build | Maven |

## Job Lifecycle

At a high level, the lifecycle is:

1. A client submits a job to the Job Service.
2. The Job Service validates and persists the job.
3. A job event is published through Kafka.
4. A Worker Service receives and executes the job.
5. The worker publishes the execution result.
6. The Job Service consumes the result and updates the job status.

## Running Locally

The exact commands and required environment variables depend on the configuration in this repository.

1. Clone the repository.
2. Ensure Docker Desktop is running.
3. Start the services defined in the Compose file:

   ```bash
   docker compose up --build
   ```

4. Check the service logs and configured ports.
5. Open the dashboard/API using the address configured by the project.

## Engineering Concepts Demonstrated

- **Event-driven architecture:** services communicate through Kafka events rather than relying entirely on synchronous calls.
- **Transactional outbox:** database changes and the events to be published are coordinated to reduce the risk of losing events.
- **Idempotency:** repeated client requests can be recognized to avoid creating duplicate jobs.
- **Retries and dead-letter handling:** failed processing can be retried, with events routed for separate handling when appropriate.
- **Leases and heartbeats:** worker ownership can be tracked and refreshed while work is in progress.
- **Concurrency:** workers process jobs asynchronously while job state is coordinated across services.

## Future Improvements

- Add automated unit and integration test coverage.
- Add metrics, tracing, and centralized log aggregation.
- Add deployment configuration for a cloud environment.
- Add load testing and document measured throughput and latency.

## Author

**Gururaj Biradar**


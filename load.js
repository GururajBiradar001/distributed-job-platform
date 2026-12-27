import http from 'k6/http';
import { check } from 'k6';

export const options = { vus: 10, iterations: 90 };

export default function () {
  const url = 'http://host.docker.internal:8080/jobs';
  const body = JSON.stringify({ type: 'REPORT_GENERATION', payload: 'load', priority: 1, maxAttempts: 3 });
  const params = { headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `run1-${__VU}-${__ITER}` } };

  const first = http.post(url, body, params);
  const second = http.post(url, body, params);   // same key again

  check(first, { 'job accepted': (r) => r.status === 201 });
  check(second, { 'no duplicate': (r) => r.status === 201 && r.json('id') === first.json('id') });
}
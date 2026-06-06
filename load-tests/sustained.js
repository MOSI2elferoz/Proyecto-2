import http from 'k6/http';
import { check } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const sustainedDuration = new Trend('sustained_duration', true);
const errorRate = new Rate('errors');

const BASE_URL = __ENV.BASE_URL || 'http://localhost:5000';

export const options = {
  scenarios: {
    sustained: {
      executor: 'constant-arrival-rate',
      rate: 50,
      timeUnit: '1s',
      duration: '30s',
      preAllocatedVUs: 30,
      maxVUs: 100,
      exec: 'sustained'
    }
  },
  thresholds: {
    http_req_duration: ['p(95)<1500', 'p(99)<2500'],
    'errors': ['rate<0.05'],
    'http_req_failed': ['rate<0.10']
  }
};

export function setup() {
  const email = `sustained_${Date.now()}@demo.com`;
  const password = 'test1234';

  http.post(
    `${BASE_URL}/api/auth/register`,
    JSON.stringify({ name: 'Sustained Test', email, password }),
    { headers: { 'Content-Type': 'application/json' } }
  );

  const loginRes = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email, password }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  const token = loginRes.json('token');

  const projectRes = http.post(
    `${BASE_URL}/api/projects`,
    JSON.stringify({ title: 'Sustained Test Project', description: 'cache warming' }),
    {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      }
    }
  );
  const projectId = projectRes.json('id');

  return { token, projectId, email, password };
}

export function sustained(data) {
  const start = Date.now();

  const authHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${data.token}`
  };

  const responses = http.batch([
    ['GET', `${BASE_URL}/api/projects`, null, { headers: authHeaders }],
    ['GET', `${BASE_URL}/api/tasks?projectId=${data.projectId}`, null, { headers: authHeaders }],
    ['GET', `${BASE_URL}/health`, null, {}]
  ]);

  sustainedDuration.add(Date.now() - start);

  const allOk = responses.every((r) => r.status === 200);
  if (!allOk) errorRate.add(1);

  check(responses[0], { 'projects 200': (r) => r.status === 200 });
  check(responses[1], { 'tasks 200': (r) => r.status === 200 });
  check(responses[2], { 'health 200': (r) => r.status === 200 });
}

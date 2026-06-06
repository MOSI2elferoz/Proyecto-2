import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const loginDuration = new Trend('login_duration', true);
const errorRate = new Rate('errors');

const BASE_URL = __ENV.BASE_URL || 'http://localhost:5000';

export const options = {
  scenarios: {
    burst_login: {
      executor: 'constant-arrival-rate',
      rate: 100,
      timeUnit: '1s',
      duration: '30s',
      preAllocatedVUs: 50,
      maxVUs: 200,
      exec: 'burstLogin'
    }
  },
  thresholds: {
    http_req_duration: ['p(95)<200', 'p(99)<500'],
    'errors': ['rate<0.01'],
    'http_req_failed': ['rate<0.05']
  }
};

export function setup() {
  const unique = `${Date.now()}_${__VU}`;
  const email = `loadtest_${unique}@demo.com`;
  const password = 'test1234';

  const registerRes = http.post(
    `${BASE_URL}/api/auth/register`,
    JSON.stringify({ name: 'Load Test User', email, password }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  check(registerRes, {
    'register status 201': (r) => r.status === 201,
    'register has token': (r) => r.json('token') !== undefined
  });
  return { email, password };
}

export function burstLogin(data) {
  const start = Date.now();
  const res = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email: data.email, password: data.password }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  loginDuration.add(Date.now() - start);

  const ok = check(res, {
    'login status 200': (r) => r.status === 200,
    'login has token': (r) => r.json('token') !== undefined
  });
  if (!ok) errorRate.add(1);

  sleep(0.1);
}

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const projectListDuration = new Trend('project_list_duration', true);
const projectCreateDuration = new Trend('project_create_duration', true);
const errorRate = new Rate('errors');

const BASE_URL = __ENV.BASE_URL || 'http://localhost:5000';

export const options = {
  scenarios: {
    crud_projects: {
      executor: 'constant-vus',
      vus: 50,
      duration: '30s',
      exec: 'crudProjects'
    }
  },
  thresholds: {
    http_req_duration: ['p(95)<300', 'p(99)<800'],
    'errors': ['rate<0.01']
  }
};

export function setup() {
  const unique = `${Date.now()}_${__VU}`;
  const email = `loadtest_crud_${unique}@demo.com`;
  const password = 'test1234';

  const regRes = http.post(
    `${BASE_URL}/api/auth/register`,
    JSON.stringify({ name: 'CRUD Test User', email, password }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  check(regRes, { 'register status 201': (r) => r.status === 201 });

  const loginRes = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email, password }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  check(loginRes, { 'login status 200': (r) => r.status === 200 });
  const token = loginRes.json('token');
  if (!token) {
    throw new Error(`Login failed, status=${loginRes.status}, body=${loginRes.body}`);
  }
  return { token };
}

export function crudProjects(data) {
  const authHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${data.token}`
  };

  const listStart = Date.now();
  const listRes = http.get(`${BASE_URL}/api/projects`, { headers: authHeaders });
  projectListDuration.add(Date.now() - listStart);
  const listOk = check(listRes, {
    'list status 200': (r) => r.status === 200,
    'list is array': (r) => Array.isArray(r.json())
  });
  if (!listOk) errorRate.add(1);

  sleep(0.3);

  const title = `k6 project ${Date.now()}_${__VU}_${__ITER}`;
  const createStart = Date.now();
  const createRes = http.post(
    `${BASE_URL}/api/projects`,
    JSON.stringify({ title, description: 'Load test project' }),
    { headers: authHeaders }
  );
  projectCreateDuration.add(Date.now() - createStart);
  const createOk = check(createRes, {
    'create status 201': (r) => r.status === 201,
    'create has id': (r) => r.json('id') !== undefined
  });
  if (!createOk) errorRate.add(1);

  sleep(0.2);
}

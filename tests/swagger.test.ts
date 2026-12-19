import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import './setup.js';
import { app } from '../src/app.js';
import { openApiSpec } from '../src/docs/openapi.spec.js';

let passed = 0;
let total = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  total++;
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.stack || err.message}`);
    throw err;
  }
}

function collectRefs(obj: any, found: string[] = []): string[] {
  if (!obj || typeof obj !== 'object') return found;
  if (Array.isArray(obj)) {
    for (const item of obj) collectRefs(item, found);
    return found;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === '$ref' && typeof v === 'string') {
      found.push(v);
    } else {
      collectRefs(v, found);
    }
  }
  return found;
}

/**
 * Invokes the Express app in-memory (no network sockets) to verify route/Swagger responses.
 */
async function invokeApp(method: string, url: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req: any = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = { host: 'localhost:5000' };
    req.socket = { remoteAddress: '127.0.0.1' };
    req.connection = req.socket;

    const chunks: Buffer[] = [];
    const headers: Record<string, any> = {};
    const res: any = new EventEmitter();
    res.statusCode = 200;
    res.headersSent = false;
    res.locals = {};
    res.setHeader = (k: string, v: any) => {
      headers[k.toLowerCase()] = v;
    };
    res.getHeader = (k: string) => headers[k.toLowerCase()];
    res.removeHeader = (k: string) => {
      delete headers[k.toLowerCase()];
    };
    res.getHeaders = () => ({ ...headers });
    res.writeHead = (code: number, hdrs?: Record<string, any>) => {
      res.statusCode = code;
      if (hdrs) {
        for (const [k, v] of Object.entries(hdrs)) headers[k.toLowerCase()] = v;
      }
      return res;
    };
    res.write = (chunk: any) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return true;
    };
    res.end = (chunk?: any) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      res.headersSent = true;
      resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') });
      return res;
    };

    try {
      (app as any)(req, res, (err: any) => {
        if (err) reject(err);
      });
    } catch (err) {
      reject(err);
    }
  });
}

async function runTests() {
  console.log('\n--- 1. Testing OpenAPI 3.0.3 Spec Completeness & $ref Integrity ---');

  await test('OpenAPI version, info, tags, and all core + Shiprocket + Admin paths exist', () => {
    assert.strictEqual(openApiSpec.openapi, '3.0.3');
    const paths = Object.keys(openApiSpec.paths);
    assert.ok(paths.length >= 60, `Expected >= 60 documented paths, found ${paths.length}`);

    const requiredPaths = [
      '/api/health',
      '/api/v1/auth/otp/request',
      '/api/v1/auth/otp/verify',
      '/api/v1/otp/send',
      '/api/v1/otp/verify',
      '/api/v1/otp/resend',
      '/api/v1/products',
      '/api/v1/categories',
      '/api/v1/combos',
      '/api/v1/cart',
      '/api/v1/orders',
      '/api/v1/admin/login',
      '/api/v1/admin/products',
      '/api/v1/admin/orders',
      '/catalog/products',
      '/catalog/collections',
      '/catalog/collection-products',
      '/webhooks/shiprocket',
      '/api/v1/shiprocket/config',
      '/api/v1/shiprocket/checkout-token',
      '/api/v1/shiprocket/orders/verify',
      '/api/v1/admin/shiprocket/refunds/initiate',
      '/api/v1/admin/shiprocket/refunds/reports'
    ];

    for (const reqPath of requiredPaths) {
      assert.ok(paths.includes(reqPath), `Missing path in OpenAPI spec: ${reqPath}`);
    }
  });

  await test('All $ref schema pointers resolve to defined components.schemas', () => {
    const refs = collectRefs(openApiSpec.paths);
    const schemas = Object.keys(openApiSpec.components.schemas);
    for (const ref of refs) {
      const prefix = '#/components/schemas/';
      assert.ok(ref.startsWith(prefix), `Unexpected ref format: ${ref}`);
      const schemaName = ref.slice(prefix.length);
      assert.ok(schemas.includes(schemaName), `Missing component schema referenced by ${ref}`);
    }
  });

  console.log('\n--- 2. Testing Express Swagger UI & OpenAPI JSON Routes ---');

  await test('GET /api-docs.json returns valid OpenAPI JSON document', async () => {
    const res = await invokeApp('GET', '/api-docs.json');
    assert.strictEqual(res.status, 200);
    const json: any = JSON.parse(res.body);
    assert.strictEqual(json.openapi, '3.0.3');
    assert.ok(json.paths['/webhooks/shiprocket']);
    assert.ok(json.paths['/catalog/products']);
  });

  await test('GET /api/docs.json returns valid OpenAPI JSON document', async () => {
    const res = await invokeApp('GET', '/api/docs.json');
    assert.strictEqual(res.status, 200);
    const json: any = JSON.parse(res.body);
    assert.strictEqual(json.openapi, '3.0.3');
  });

  await test('GET /api-docs/ serves interactive Swagger UI HTML', async () => {
    const res = await invokeApp('GET', '/api-docs/');
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('swagger-ui') || res.body.includes('Swagger UI'));
  });

  await test('GET /api/docs/ serves interactive Swagger UI HTML', async () => {
    const res = await invokeApp('GET', '/api/docs/');
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('swagger-ui') || res.body.includes('Swagger UI'));
  });

  console.log(`\n========================================`);
  console.log(`🎉 ALL ${passed}/${total} SWAGGER TESTS PASSED!`);
  console.log(`========================================\n`);
}

runTests().catch(err => {
  console.error('\n❌ Swagger test suite failed:', err);
  process.exit(1);
});

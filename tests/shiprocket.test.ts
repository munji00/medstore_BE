import assert from 'node:assert/strict';
import crypto from 'crypto';
import { EventEmitter } from 'node:events';
import './setup.js';
import { app } from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { store } from '../src/db/store.js';
import { CartService } from '../src/modules/cart/cart.service.js';
import { cache } from '../src/infrastructure/redis/cache.js';
import { RedisKeys } from '../src/infrastructure/redis/keys.js';
import { signShiprocketPayload, verifyShiprocketHmac } from '../src/modules/shiprocket/shiprocket.crypto.js';
import { shiprocketClient } from '../src/modules/shiprocket/shiprocket.client.js';
import { shiprocketCatalogService, toAbsoluteAssetUrl } from '../src/modules/shiprocket/shiprocket-catalog.service.js';
import { shiprocketCheckoutService } from '../src/modules/shiprocket/shiprocket-checkout.service.js';
import { shiprocketWebhookService } from '../src/modules/shiprocket/shiprocket-webhook.service.js';
import { shiprocketOrderService } from '../src/modules/shiprocket/shiprocket-order.service.js';
import { shiprocketRefundService } from '../src/modules/shiprocket/shiprocket-refund.service.js';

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

async function runTests() {
  // Configure test Shiprocket env values
  ENV.SHIPROCKET_ENV = 'staging';
  ENV.SHIPROCKET_BASE_URL = 'https://fastrr-api-dev.pickrr.com';
  ENV.SHIPROCKET_API_KEY = 'TEST_SR_KEY_123';
  ENV.SHIPROCKET_API_SECRET = 'TEST_SR_SECRET_XYZ';
  ENV.SHIPROCKET_WEBHOOK_SECRET = 'TEST_SR_SECRET_XYZ';
  ENV.SHIPROCKET_CHECKOUT_ENABLED = true;
  ENV.PUBLIC_ASSET_BASE_URL = 'https://store.example.com';

  // Seed test category & product with combo in memory store for deterministic tests
  const testCategoryId = 'cat_sr_test_1';
  const testProductId = 'prod_sr_test_1';
  const testComboId = 'combo_sr_test_1';

  store.categories.push({
    id: testCategoryId,
    name: 'Immunity Boosters',
    slug: 'immunity-boosters',
    count: 1
  });

  store.products.push({
    id: testProductId,
    slug: 'amla-tulsi-juice',
    sku: 'MED-SR-001',
    name: 'Amla Tulsi Juice',
    shortBenefit: 'Daily immunity support',
    category: 'Immunity Boosters',
    categoryId: testCategoryId,
    dosageForm: 'Syrups and juices',
    brand: 'SidHerbs',
    manufacturer: 'MedStore Labs',
    packSize: '500 ml',
    mrp: 599,
    price: 499,
    discountPercent: 17,
    rating: 4.8,
    reviewCount: 12,
    stock: 20,
    isRxRequired: false,
    isReturnable: true,
    returnDays: 7,
    status: 'Published',
    primaryImage: '/uploads/products/amla.jpg',
    secondaryImage: '/uploads/products/amla2.jpg',
    galleryImages: ['/uploads/products/amla.jpg'],
    description: 'Pure Ayurvedic Amla & Tulsi extract',
    uses: ['Immunity'],
    directions: '30ml daily',
    composition: 'Amla 70%, Tulsi 30%',
    sideEffects: 'None',
    warnings: 'Keep cool',
    storage: 'Cool dry place',
    combos: [
      {
        id: testComboId,
        productId: testProductId,
        name: 'Pack of 2',
        quantity: 2,
        price: 899,
        mrp: 1198,
        image: '/uploads/combos/amla-pack2.jpg',
        isActive: true
      }
    ],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z'
  });

  console.log('\n--- 1. Testing Shiprocket HMAC-SHA256 Signing & Verification ---');

  await test('signShiprocketPayload produces exact Base64 HMAC-SHA256 matching Node crypto', () => {
    const body = JSON.stringify({ order_id: 'sr_123', timestamp: '2026-12-18T12:00:00.000Z' });
    const expected = crypto.createHmac('sha256', 'TEST_SR_SECRET_XYZ').update(body).digest('base64');
    const actual = signShiprocketPayload(body, 'TEST_SR_SECRET_XYZ');
    assert.strictEqual(actual, expected);
  });

  await test('verifyShiprocketHmac validates authentic signatures and rejects tampered payloads/lengths', () => {
    const body = '{"order_id":"sr_123","status":"SUCCESS"}';
    const sig = signShiprocketPayload(body, 'TEST_SR_SECRET_XYZ');
    assert.strictEqual(verifyShiprocketHmac(body, sig, 'TEST_SR_SECRET_XYZ'), true);
    assert.strictEqual(verifyShiprocketHmac('{"order_id":"sr_123","status":"FAILED"}', sig, 'TEST_SR_SECRET_XYZ'), false);
    assert.strictEqual(verifyShiprocketHmac(body, 'short-bad-sig', 'TEST_SR_SECRET_XYZ'), false);
  });

  console.log('\n--- 2. Testing Catalog APIs & Unique Long Integer ID Mapping ---');

  await test('toAbsoluteAssetUrl resolves relative upload paths to full public URLs', () => {
    assert.strictEqual(
      toAbsoluteAssetUrl('/uploads/products/amla.jpg'),
      'https://store.example.com/uploads/products/amla.jpg'
    );
    assert.strictEqual(
      toAbsoluteAssetUrl('https://cdn.example.com/img.png'),
      'https://cdn.example.com/img.png'
    );
  });

  let defaultVariantId = '';
  let comboVariantId = '';

  await test('Catalog products export unique long-integer IDs and include both default variant & combo variant', async () => {
    const res = await shiprocketCatalogService.getPaginatedProducts(1, 100);
    assert.ok(res.total >= 1);
    const prod = res.products.find(p => p.handle === 'amla-tulsi-juice');
    assert.ok(prod, 'Test product must be exported');
    assert.strictEqual(typeof prod.id, 'number');
    assert.ok(Number.isInteger(prod.id) && prod.id > 1_000_000_000, 'Product ID must be positive long integer');
    assert.strictEqual(prod.variants.length, 2, 'Should include default single pack + active Pack of 2 combo');

    const v0 = prod.variants[0];
    const v1 = prod.variants[1];
    assert.notStrictEqual(v0.id, v1.id);
    assert.strictEqual(v0.price, '499.00');
    assert.strictEqual(v1.price, '899.00');
    assert.strictEqual(v1.quantity, 10, 'Combo stock of pack-2 with 20 units should be 10');
    defaultVariantId = String(v0.id);
    comboVariantId = String(v1.id);
  });

  await test('Catalog collections and collection-products resolve numeric collection_id cleanly', async () => {
    const cols = await shiprocketCatalogService.getPaginatedCollections(1, 100);
    const col = cols.collections.find(c => c.handle === 'immunity-boosters');
    assert.ok(col && typeof col.id === 'number' && col.id > 1_000_000_000);

    const byCol = await shiprocketCatalogService.getCollectionProducts(String(col.id), 1, 100);
    assert.ok(byCol.products.some(p => p.handle === 'amla-tulsi-juice'));
  });

  await test('resolveShiprocketVariantId resolves numeric variant ID back to product or combo', async () => {
    const resolvedCombo = await shiprocketCatalogService.resolveShiprocketVariantId(comboVariantId);
    assert.ok(resolvedCombo);
    assert.strictEqual(resolvedCombo.product.id, testProductId);
    assert.strictEqual(resolvedCombo.combo?.id, testComboId);
    assert.strictEqual(resolvedCombo.price, 899);
  });

  console.log('\n--- 3. Testing Signed Shiprocket Client, Checkout Token & Error Handling ---');

  const originalFetch = globalThis.fetch;

  await test('ShiprocketClient sends X-Api-Key, valid X-Api-HMAC-SHA256, and handles 511 cleanly', async () => {
    globalThis.fetch = (async (_url: any, init: any) => {
      const sentBody = init.body as string;
      const sentSig = init.headers['X-Api-HMAC-SHA256'];
      assert.strictEqual(init.headers['X-Api-Key'], 'TEST_SR_KEY_123');
      assert.strictEqual(verifyShiprocketHmac(sentBody, sentSig, 'TEST_SR_SECRET_XYZ'), true);

      return new Response(JSON.stringify({ ok: false, error: 'Bad HMAC' }), { status: 511 });
    }) as any;

    const res = await shiprocketClient.getOrderDetails('sr_bad_auth');
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.statusCode, 511);
  });

  await test('ShiprocketCheckoutService creates server-verified checkout token without trusting client prices', async () => {
    let capturedBody: any = null;
    globalThis.fetch = (async (url: any, init: any) => {
      assert.ok(String(url).endsWith('/api/v1/access-token/checkout'));
      capturedBody = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          ok: true,
          result: {
            token: 'sr_tok_live_abc123',
            expires_at: '2026-12-18T13:30:00.000Z',
            data: { order_id: 'sr_ord_990011' }
          }
        }),
        { status: 200 }
      );
    }) as any;

    const out = await shiprocketCheckoutService.createCheckoutToken({
      cartId: 'cart_sr_1',
      productId: testProductId,
      comboId: testComboId,
      quantity: 2
    });

    assert.strictEqual(out.token, 'sr_tok_live_abc123');
    assert.strictEqual(out.shiprocketOrderId, 'sr_ord_990011');
    assert.strictEqual(capturedBody.cart_data.items[0].variant_id, comboVariantId);
    assert.strictEqual(capturedBody.cart_data.items[0].quantity, 2);
    assert.strictEqual(capturedBody.cart_data.items[0].catalog_data, undefined, 'Custom pricing must NOT be sent unless requested');
    assert.ok(capturedBody.timestamp, 'ISO timestamp must be present');
  });

  console.log('\n--- 4. Testing Webhook Signature Verification, Idempotency & Atomic Stock ---');

  await test('Webhook rejects invalid HMAC signature with 401', async () => {
    const raw = JSON.stringify({ order_id: 'sr_ord_990011', status: 'SUCCESS' });
    await assert.rejects(
      async () => {
        await shiprocketWebhookService.handleIncomingWebhook({
          rawBody: raw,
          payload: JSON.parse(raw),
          signatureHeader: 'invalid_hmac_signature',
          awaitProcessing: true
        });
      },
      (err: any) => err.statusCode === 401
    );
  });

  const webhookSuccessPayload = {
    order_id: 'sr_ord_990011',
    fastrr_order_id: '113535999',
    platform_order_id: 'sr_ord_990011',
    status: 'SUCCESS',
    source: 'm-web',
    phone: '9876543210',
    email: 'customer@example.com',
    shipping_plan: 'Express',
    rto_prediction: 'low',
    edd: '2026-12-22',
    payment_type: 'PREPAID',
    payment_status: 'Success',
    payments: [
      {
        txn_id: 'txn_12345',
        payment_status: 'Success',
        gateway: 'Razorpay',
        payment_method: 'UPI',
        amount: 1798,
        pg_transaction_id: 'order_rzp_123'
      }
    ],
    shipping_address: {
      first_name: 'Aarav',
      last_name: 'Mehta',
      phone: '9876543210',
      line1: '12 MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001'
    },
    cart_data: {
      items: [
        { variant_id: comboVariantId, quantity: 2 } // 2 x Pack of 2 = 4 units stock!
      ],
      custom_attributes: { cart_id: 'cart_sr_1' }
    },
    subtotal_price: 1798,
    total_amount_payable: 1798,
    order_created_date: '2026-12-18T12:15:00Z'
  };

  await test('Signed SUCCESS webhook stores order, decrements stock once, and is idempotent across duplicates', async () => {
    const raw = JSON.stringify(webhookSuccessPayload);
    const sig = signShiprocketPayload(raw, ENV.SHIPROCKET_WEBHOOK_SECRET);

    // Ensure clean dedup cache key
    const first = await shiprocketWebhookService.handleIncomingWebhook({
      rawBody: raw,
      payload: webhookSuccessPayload as any,
      signatureHeader: sig,
      awaitProcessing: true
    });

    assert.strictEqual(first.accepted, true);
    assert.strictEqual(first.duplicate, false);
    assert.strictEqual(first.hmacVerified, true);

    const saved = store.orders.find((o: any) => o.shiprocketOrderId === 'sr_ord_990011');
    assert.ok(saved, 'Order must be stored');
    assert.strictEqual(saved.orderNumber, 'SR-113535999');
    assert.strictEqual(saved.status, 'Confirmed');
    assert.strictEqual(saved.paymentStatus, 'Paid');
    assert.strictEqual(saved.total, 1798);

    const productAfter = store.products.find(p => p.id === testProductId)!;
    assert.strictEqual(productAfter.stock, 16, 'Stock should decrease from 20 to 16 (2 x Pack of 2 = 4 units)');

    // Second duplicate webhook delivery
    const second = await shiprocketWebhookService.handleIncomingWebhook({
      rawBody: raw,
      payload: webhookSuccessPayload as any,
      signatureHeader: sig,
      awaitProcessing: true
    });
    assert.strictEqual(second.duplicate, true);
    assert.strictEqual(productAfter.stock, 16, 'Duplicate webhook must NOT deduct stock twice');
  });

  await test('Stale INITIATED status update cannot downgrade an already SUCCESS order', async () => {
    await shiprocketOrderService.ingestShiprocketOrder(
      {
        order_id: 'sr_ord_990011',
        status: 'INITIATED'
      },
      'WEBHOOK',
      { verifyRemote: false }
    );
    const saved = store.orders.find((o: any) => o.shiprocketOrderId === 'sr_ord_990011');
    assert.strictEqual(saved?.status, 'Confirmed', 'Order status must remain Confirmed');
  });

  console.log('\n--- 5. Testing Untrusted Redirect Verification & Refunds ---');

  await test('verifyRedirectOrder queries authoritative Shiprocket Details API rather than trusting redirect params', async () => {
    let calledDetails = false;
    globalThis.fetch = (async (url: any, _init: any) => {
      if (String(url).endsWith('/api/v1/custom-platform-order/details')) {
        calledDetails = true;
        return new Response(JSON.stringify({ ok: true, result: webhookSuccessPayload }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    }) as any;

    const verified = await shiprocketOrderService.verifyRedirectOrder('sr_ord_990011');
    assert.strictEqual(calledDetails, true, 'Must call server-to-server Order Details API');
    assert.strictEqual(verified.verifiedStatus, 'SUCCESS');
    assert.strictEqual(verified.order?.orderNumber, 'SR-113535999');
  });

  await test('ShiprocketRefundService validates amount > 0, enforces max order total, and calls /external/refund/initiate', async () => {
    await assert.rejects(
      async () => shiprocketRefundService.initiateRefund({ orderIdOrNumber: 'sr_ord_990011', amount: 0 }),
      (err: any) => err.statusCode === 400
    );

    await assert.rejects(
      async () => shiprocketRefundService.initiateRefund({ orderIdOrNumber: 'sr_ord_990011', amount: 99999 }),
      (err: any) => err.statusCode === 400
    );

    let refundPayloadSent: any = null;
    globalThis.fetch = (async (url: any, init: any) => {
      assert.ok(String(url).endsWith('/api/v1/external/refund/initiate'));
      refundPayloadSent = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          status: true,
          data: {
            success: true,
            data: {
              id: 'ref_uuid_1',
              transaction_id: 'Shxnmt123',
              amount: 500,
              status: 'INITIATED'
            }
          }
        }),
        { status: 200 }
      );
    }) as any;

    const res = await shiprocketRefundService.initiateRefund({
      orderIdOrNumber: 'SR-113535999',
      amount: 500,
      reason: 'Partial refund test'
    });
    assert.strictEqual(refundPayloadSent.amount, 500);
    assert.strictEqual(refundPayloadSent.order_id, 'sr_ord_990011');
    assert.strictEqual(res.status, 'INITIATED');
  });

  console.log('\n--- 6. Testing BigInt JSON Serialization in Express & Redis Cache ---');

  await test('Express JSON response and cache.set serialize Prisma BigInt catalog IDs cleanly', async () => {
    const cartService = new CartService();
    await cartService.addItem('guest_default_cart', testProductId, 1, testComboId);

    const prodInStore = store.products.find(p => p.id === testProductId)!;
    assert.strictEqual(typeof prodInStore.shiprocketProductId, 'bigint', 'Expected BigInt shiprocketProductId');

    // Verify cache.set handles BigInt safely
    await cache.set('test:bigint:key', { product: prodInStore }, 10);
    const cached = await cache.get<any>('test:bigint:key');
    assert.strictEqual(typeof cached.product.shiprocketProductId, 'number');
    await cache.del('test:bigint:key');

    // Verify Express GET /api/v1/cart does not throw "Do not know how to serialize a BigInt"
    const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req: any = new EventEmitter();
      req.method = 'GET';
      req.url = '/api/v1/cart';
      req.originalUrl = '/api/v1/cart';
      req.headers = { host: 'localhost:5000' };
      req.socket = { remoteAddress: '127.0.0.1' };
      req.connection = req.socket;

      const chunks: Buffer[] = [];
      const headers: Record<string, any> = {};
      const mockRes: any = new EventEmitter();
      mockRes.statusCode = 200;
      mockRes.locals = {};
      mockRes.setHeader = (k: string, v: any) => { headers[k.toLowerCase()] = v; };
      mockRes.getHeader = (k: string) => headers[k.toLowerCase()];
      mockRes.removeHeader = (k: string) => { delete headers[k.toLowerCase()]; };
      mockRes.getHeaders = () => ({ ...headers });
      mockRes.writeHead = (code: number, hdrs?: Record<string, any>) => {
        mockRes.statusCode = code;
        if (hdrs) for (const [k, v] of Object.entries(hdrs)) headers[k.toLowerCase()] = v;
        return mockRes;
      };
      mockRes.write = (c: any) => { if (c) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c))); return true; };
      mockRes.end = (c?: any) => {
        if (c) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c)));
        resolve({ status: mockRes.statusCode, body: Buffer.concat(chunks).toString('utf8') });
        return mockRes;
      };
      (app as any)(req, mockRes, (err: any) => { if (err) reject(err); });
    });

    assert.strictEqual(res.status, 200);
    const json = JSON.parse(res.body);
    assert.strictEqual(json.success, true);
    assert.strictEqual(json.data.items.length, 1);
    assert.strictEqual(typeof json.data.items[0].product.shiprocketProductId, 'number');
  });

  // Restore fetch and clean dedup keys
  globalThis.fetch = originalFetch;
  await cache.del(RedisKeys.shiprocketSession('sr_ord_990011'));

  console.log(`\n========================================`);
  console.log(`🎉 ALL ${passed}/${total} SHIPROCKET TESTS PASSED!`);
  console.log(`========================================\n`);
}

runTests().catch(err => {
  console.error('\n❌ Shiprocket test suite failed:', err);
  process.exit(1);
});

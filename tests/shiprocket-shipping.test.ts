import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough, Readable } from 'node:stream';
import './setup.js';
import { app } from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { prisma } from '../src/infrastructure/database/prisma.js';
import { cache } from '../src/infrastructure/redis/cache.js';
import { RedisKeys } from '../src/infrastructure/redis/keys.js';
import { shiprocketShippingClient } from '../src/modules/shipping/shiprocket-shipping.client.js';
import {
  shiprocketFulfillmentService,
  mapShiprocketShipmentStatus,
  shouldTransitionOrderStatus
} from '../src/modules/shipping/shiprocket-fulfillment.service.js';
import { ShippingService } from '../src/modules/shipping/shipping.service.js';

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

async function invokeApp(
  method: string,
  url: string,
  headers: Record<string, string> = {},
  bodyObj?: any
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const rawBody = bodyObj !== undefined ? Buffer.from(JSON.stringify(bodyObj), 'utf8') : Buffer.alloc(0);
    const req: any = new Readable({ read() {} });
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = {
      host: 'localhost:5000',
      'content-type': 'application/json',
      'content-length': String(rawBody.length),
      ...headers
    };
    const sock: any = new PassThrough();
    sock.remoteAddress = '127.0.0.1';
    req.socket = sock;
    req.connection = sock;
    if (rawBody.length > 0) req.push(rawBody);
    req.push(null);

    const chunks: Buffer[] = [];
    const resHeaders: Record<string, any> = {};
    const res: any = new EventEmitter();
    res.statusCode = 200;
    res.headersSent = false;
    res.locals = {};
    res.setHeader = (k: string, v: any) => {
      resHeaders[k.toLowerCase()] = v;
    };
    res.getHeader = (k: string) => resHeaders[k.toLowerCase()];
    res.removeHeader = (k: string) => {
      delete resHeaders[k.toLowerCase()];
    };
    res.getHeaders = () => ({ ...resHeaders });
    res.writeHead = (code: number, hdrs?: Record<string, any>) => {
      res.statusCode = code;
      if (hdrs) {
        for (const [k, v] of Object.entries(hdrs)) resHeaders[k.toLowerCase()] = v;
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
      const text = Buffer.concat(chunks).toString('utf8');
      try {
        resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null });
      } catch {
        resolve({ status: res.statusCode, body: text });
      }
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
  ENV.SHIPROCKET_API_EMAIL = 'api@sidherbs.test';
  ENV.SHIPROCKET_API_PASSWORD = 'super-secret-password-never-log';
  ENV.SHIPROCKET_SHIPPING_BASE_URL = 'https://apiv2.shiprocket.test/v1/external';
  ENV.SHIPROCKET_PICKUP_LOCATION = 'Warehouse-Hyd';
  ENV.SHIPROCKET_PICKUP_PINCODE = '500078';
  ENV.SHIPROCKET_TRACKING_WEBHOOK_TOKEN = 'track_secret_token_987';
  ENV.SHIPROCKET_REQUIRE_TRACKING_TOKEN = true;

  const originalFetch = globalThis.fetch;
  const originalFindFirst = prisma.order.findFirst;
  const originalUpdate = prisma.order.update;
  const originalProductFindMany = prisma.product.findMany;

  // In-memory mock PostgreSQL row
  const mockDbOrder: any = {
    id: 'ord_db_ship_1',
    orderNumber: 'ORD-SHIP-1001',
    userId: 'usr_1',
    customerName: 'Aarav Sharma',
    customerMobile: '+91 9876543210',
    addressSnapshot: {
      fullName: 'Aarav Sharma',
      phone: '9876543210',
      line1: '12-34 Jubilee Hills',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500033'
    },
    items: [
      {
        productId: 'prod_1',
        nameSnapshot: 'Ashwagandha Churna',
        price: 499,
        mrp: 599,
        quantity: 2,
        isReturnable: true,
        product: { id: 'prod_1', sku: 'ASH-200', packSize: '200g', name: 'Ashwagandha Churna' }
      }
    ],
    subtotal: 998,
    couponDiscount: 0,
    deliveryFee: 0,
    codFee: 0,
    total: 998,
    paymentMethod: 'UPI',
    paymentStatus: 'PAID',
    courier: 'Shiprocket',
    awbNumber: null,
    courierTrackingUrl: null,
    srShipmentId: null,
    srShippingOrderId: null,
    courierCompanyId: null,
    shippingLabelUrl: null,
    pickupScheduledDate: null,
    trackingScans: null,
    status: 'CONFIRMED',
    placedAt: new Date('2026-12-24T09:00:00Z'),
    expectedDeliveryDate: '',
    timelineSnapshot: [
      {
        status: 'Confirmed',
        title: 'Order Confirmed',
        description: 'Confirmed',
        timestamp: '2026-12-24T09:00:00Z',
        completed: true,
        isCurrent: true
      }
    ]
  };

  (prisma.order as any).findFirst = async (args: any) => {
    const ors: any[] = args?.where?.OR || [];
    const matched = ors.some((cond) =>
      Object.entries(cond).every(([k, v]) => mockDbOrder[k] === v)
    );
    return matched ? { ...mockDbOrder, items: mockDbOrder.items } : null;
  };

  (prisma.order as any).update = async (args: any) => {
    if (args?.where?.id === mockDbOrder.id && args?.data) {
      Object.assign(mockDbOrder, args.data);
    }
    return { ...mockDbOrder };
  };

  (prisma.product as any).findMany = async () => [
    { id: 'prod_1', sku: 'ASH-200', packSize: '200g', name: 'Ashwagandha Churna' }
  ];

  try {
    console.log('\n--- 1. Shiprocket Shipping JWT Cache & 401 Auto-Refresh ---');

    let loginCalls = 0;
    let serviceabilityCalls = 0;

    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/login')) {
        loginCalls++;
        const token = loginCalls === 1 ? 'jwt_token_v1' : 'jwt_token_v2';
        return new Response(JSON.stringify({ token }), { status: 200 });
      }
      if (url.includes('/courier/serviceability/')) {
        serviceabilityCalls++;
        const auth = (init?.headers as Record<string, string>)?.Authorization || '';
        if (auth === 'Bearer jwt_token_v1' && serviceabilityCalls === 1) {
          return new Response(JSON.stringify({ message: 'Token expired' }), { status: 401 });
        }
        return new Response(
          JSON.stringify({
            data: {
              available_courier_companies: [
                { courier_name: 'Delhivery Air', estimated_delivery_days: '2', rate: 58, cod: 1, etd: '27 Dec 2026' }
              ]
            }
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    }) as any;

    await cache.del(RedisKeys.shippingAuthToken());
    await cache.del(RedisKeys.courierServiceability('500078', '500033', '0.5', 1));

    await test('Fetches token via /auth/login, retries once on 401, caches refreshed JWT', async () => {
      const shippingSvc = new ShippingService();
      const estimate = await shippingSvc.checkPincode('500033', 0.5, true);
      assert.strictEqual(loginCalls, 2);
      assert.strictEqual(serviceabilityCalls, 2);
      assert.strictEqual(estimate.courier, 'Delhivery Air');
      assert.strictEqual(estimate.deliveryFee, 58);

      // Second call hits Redis serviceability cache without extra HTTP calls
      const cachedEstimate = await shippingSvc.checkPincode('500033', 0.5, true);
      assert.strictEqual(cachedEstimate.courier, 'Delhivery Air');
      assert.strictEqual(serviceabilityCalls, 2);
    });

    console.log('\n--- 2. Status Mapping & Non-Regressing Transition Guards ---');

    await test('Maps Shiprocket status IDs and blocks backward regressions', () => {
      assert.strictEqual(mapShiprocketShipmentStatus(6), 'SHIPPED');
      assert.strictEqual(mapShiprocketShipmentStatus(42), 'SHIPPED');
      assert.strictEqual(mapShiprocketShipmentStatus(18), 'IN_TRANSIT');
      assert.strictEqual(mapShiprocketShipmentStatus(17), 'OUT_FOR_DELIVERY');
      assert.strictEqual(mapShiprocketShipmentStatus(7), 'DELIVERED');
      assert.strictEqual(mapShiprocketShipmentStatus(8), 'CANCELLED');
      assert.strictEqual(mapShiprocketShipmentStatus(9), 'RETURN_REQUESTED');
      assert.strictEqual(mapShiprocketShipmentStatus(10), 'RETURNED');
      assert.strictEqual(mapShiprocketShipmentStatus(undefined, 'Out For Delivery'), 'OUT_FOR_DELIVERY');

      assert.strictEqual(shouldTransitionOrderStatus('CONFIRMED', 'PACKED'), true);
      assert.strictEqual(shouldTransitionOrderStatus('SHIPPED', 'OUT_FOR_DELIVERY'), true);
      assert.strictEqual(shouldTransitionOrderStatus('DELIVERED', 'IN_TRANSIT'), false);
      assert.strictEqual(shouldTransitionOrderStatus('CANCELLED', 'SHIPPED'), false);
      assert.strictEqual(shouldTransitionOrderStatus('DELIVERED', 'RETURN_REQUESTED'), true);
    });

    console.log('\n--- 3. Idempotent Order Dispatch (Adhoc + AWB + Pickup + Label) ---');

    let adhocCalls = 0;
    let awbCalls = 0;
    let pickupCalls = 0;
    let labelCalls = 0;
    let capturedCourierId: any = null;

    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (url.endsWith('/settings/company/pickup')) {
        return new Response(
          JSON.stringify({
            data: {
              shipping_address: [
                { pickup_location: 'Warehouse-Hyd', pin_code: '500078', is_primary_location: 1 }
              ]
            }
          }),
          { status: 200 }
        );
      }
      if (url.includes('/courier/serviceability/')) {
        return new Response(
          JSON.stringify({
            data: {
              recommended_courier_company_id: 55,
              available_courier_companies: [
                { courier_company_id: 44, courier_name: 'Xpressbees Air', rate: 64, estimated_delivery_days: '3', etd: '28 Dec 2026', rating: 4.1, cod: 1, is_surface: 0 },
                { courier_company_id: 55, courier_name: 'Bluedart Surface', rate: 72, estimated_delivery_days: '2', etd: '27 Dec 2026', rating: 4.6, cod: 1, is_surface: 1 }
              ]
            }
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/orders/create/adhoc')) {
        adhocCalls++;
        const payload = JSON.parse(String(init?.body || '{}'));
        assert.strictEqual(payload.order_id, 'ORD-SHIP-1001');
        assert.strictEqual(payload.payment_method, 'Prepaid');
        assert.strictEqual(payload.billing_pincode, '500033');
        return new Response(JSON.stringify({ order_id: 991100, shipment_id: 882200, status: 'NEW' }), { status: 200 });
      }
      if (url.endsWith('/courier/assign/awb')) {
        awbCalls++;
        const body = JSON.parse(String(init?.body || '{}'));
        capturedCourierId = body.courier_id;
        return new Response(
          JSON.stringify({
            awb_assign_status: 1,
            response: {
              data: {
                shipment_id: 882200,
                awb_code: 'AWB778899',
                courier_name: 'Bluedart Surface',
                courier_company_id: 55
              }
            }
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/courier/generate/pickup')) {
        pickupCalls++;
        return new Response(
          JSON.stringify({ pickup_status: 1, response: { pickup_scheduled_date: '2026-12-25 10:00:00' } }),
          { status: 200 }
        );
      }
      if (url.endsWith('/courier/generate/label')) {
        labelCalls++;
        return new Response(
          JSON.stringify({ label_created: 1, label_url: 'https://labels.shiprocket.test/label-882200.pdf' }),
          { status: 200 }
        );
      }
      if (url.includes('/courier/track/awb/')) {
        return new Response(
          JSON.stringify({
            tracking_data: {
              shipment_status: 7,
              etd: '27 Dec 2026',
              track_url: 'https://shiprocket.co/tracking/AWB778899',
              shipment_track: [{ awb_code: 'AWB778899', courier_name: 'Bluedart Surface', current_status: 'Delivered' }],
              shipment_track_activities: [
                { date: '2026-12-26 14:15:00', status: 'DLVD', activity: 'Delivered to customer', location: 'Hyderabad' }
              ]
            }
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/orders/cancel')) {
        return new Response(JSON.stringify({ status: 200, message: 'Order cancelled' }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    }) as any;

    await test('Fetches serviceable couriers for admin selection (including pickup pincode auto-lookup)', async () => {
      ENV.SHIPROCKET_PICKUP_PINCODE = '';
      await cache.del(RedisKeys.shippingPickupPostcode());
      await cache.del(RedisKeys.courierServiceability('500078', '500033', '0.5', 0));
      const res = await shiprocketFulfillmentService.getServiceableCouriersForOrder('ORD-SHIP-1001');
      assert.strictEqual(res.pickupPostcode, '500078');
      assert.strictEqual(res.deliveryPostcode, '500033');
      assert.strictEqual(res.couriers.length, 2);
      assert.strictEqual(res.couriers[0].courierCompanyId, 55);
      assert.strictEqual(res.couriers[0].recommended, true);
      ENV.SHIPROCKET_PICKUP_PINCODE = '500078';
    });

    await test('Creates Shiprocket order, assigns admin-chosen courierId, schedules pickup & generates label', async () => {
      const result = await shiprocketFulfillmentService.dispatchOrder('ORD-SHIP-1001', {
        courierId: 55,
        adminName: 'TestAdmin'
      });
      assert.strictEqual(capturedCourierId, 55);
      assert.strictEqual(result.srShippingOrderId, '991100');
      assert.strictEqual(result.srShipmentId, '882200');
      assert.strictEqual(result.awbNumber, 'AWB778899');
      assert.strictEqual(result.courier, 'Bluedart Surface');
      assert.strictEqual(result.shippingLabelUrl, 'https://labels.shiprocket.test/label-882200.pdf');
      assert.strictEqual(mockDbOrder.status, 'PACKED');
    });

    await test('Repeated dispatchOrder skips already completed steps idempotently', async () => {
      await shiprocketFulfillmentService.dispatchOrder('ORD-SHIP-1001', { adminName: 'TestAdmin' });
      assert.strictEqual(adhocCalls, 1);
      assert.strictEqual(awbCalls, 1);
      assert.strictEqual(pickupCalls, 1);
      assert.strictEqual(labelCalls, 1);
    });

    console.log('\n--- 4. Secure Courier Tracking Webhook & HTTP Endpoint ---');

    await test('Rejects missing or invalid x-api-key header with 401', () => {
      assert.strictEqual(shiprocketFulfillmentService.verifyTrackingWebhookToken('').ok, false);
      assert.strictEqual(shiprocketFulfillmentService.verifyTrackingWebhookToken('wrong_token').ok, false);
      assert.strictEqual(shiprocketFulfillmentService.verifyTrackingWebhookToken('track_secret_token_987').ok, true);
    });

    await test('POST /webhooks/courier-tracking returns 401 without valid key and 200 OK with valid key', async () => {
      const badRes = await invokeApp('POST', '/webhooks/courier-tracking', { 'x-api-key': 'bad' }, { awb: 'AWB778899' });
      assert.strictEqual(badRes.status, 401);

      const goodRes = await invokeApp(
        'POST',
        '/webhooks/courier-tracking',
        { 'x-api-key': 'track_secret_token_987' },
        { awb: 'AWB778899', current_status_id: 18, current_status: 'IN TRANSIT', scans: [] }
      );
      assert.strictEqual(goodRes.status, 200);
      assert.strictEqual(goodRes.body?.success, true);
    });

    await test('handleTrackingWebhook updates status, scans & deduplicates exact repeats', async () => {
      const res1 = await shiprocketFulfillmentService.handleTrackingWebhook({
        awb: 'AWB778899',
        current_status_id: 17,
        current_status: 'OUT FOR DELIVERY',
        current_timestamp: '2026-12-26 08:30:00',
        edd: '26 Dec 2026',
        scans: [
          {
            date: '2026-12-26 08:30:00',
            status: 'OFD',
            activity: 'Out for delivery - Agent assigned',
            location: 'Jubilee Hills Hub'
          }
        ]
      });
      assert.strictEqual(res1.matched, true);
      assert.strictEqual(res1.status, 'OUT_FOR_DELIVERY');
      assert.strictEqual(mockDbOrder.status, 'OUT_FOR_DELIVERY');
      assert.strictEqual(mockDbOrder.trackingScans.length, 1);

      // Exact duplicate call
      const dupRes = await shiprocketFulfillmentService.handleTrackingWebhook({
        awb: 'AWB778899',
        current_status_id: 17,
        current_status: 'OUT FOR DELIVERY',
        current_timestamp: '2026-12-26 08:30:00',
        scans: [{ date: '2026-12-26 08:30:00' }]
      });
      assert.strictEqual(dupRes.duplicate, true);
    });

    console.log('\n--- 5. Live Refresh Tracking & Shipment Cancel Sync ---');

    await test('refreshTracking fetches live Shiprocket AWB state to Delivered', async () => {
      const refreshed = await shiprocketFulfillmentService.refreshTracking('ORD-SHIP-1001');
      assert.strictEqual(refreshed.refreshed, true);
      assert.strictEqual(refreshed.status, 'Delivered');
      assert.strictEqual(mockDbOrder.status, 'DELIVERED');
    });

    await test('cancelShipmentForOrder invokes Shiprocket /orders/cancel safely', async () => {
      const cancelled = await shiprocketFulfillmentService.cancelShipmentForOrder({
        id: mockDbOrder.id,
        orderNumber: mockDbOrder.orderNumber,
        srShippingOrderId: mockDbOrder.srShippingOrderId
      });
      assert.strictEqual(cancelled.cancelledOnShiprocket, true);
    });

    await test('Resolves pickup_location by pincode fallback, maps addressLine, and surfaces HTTP 200 status_code>=400 errors', async () => {
      const savedEnvLoc = ENV.SHIPROCKET_PICKUP_LOCATION;
      const savedEnvPin = ENV.SHIPROCKET_PICKUP_PINCODE;
      ENV.SHIPROCKET_PICKUP_LOCATION = 'Primary';
      ENV.SHIPROCKET_PICKUP_PINCODE = '262405';

      mockDbOrder.srShippingOrderId = null;
      mockDbOrder.srShipmentId = null;
      mockDbOrder.awbNumber = null;
      mockDbOrder.addressSnapshot = {
        fullName: 'Mohd',
        phone: '9045336583',
        addressLine: 'Near Noori Masjid, Richha',
        city: 'Bareilly',
        state: 'Uttar Pradesh',
        pincode: '243201'
      };

      let capturedAdhocPayload: any = null;
      globalThis.fetch = (async (url: string, init?: RequestInit) => {
        if (url.endsWith('/settings/company/pickup')) {
          return new Response(
            JSON.stringify({
              data: {
                shipping_address: [
                  { pickup_location: 'Doctor House', pin_code: '243201', is_primary_location: 1 },
                  { pickup_location: 'uk', pin_code: '262405', is_primary_location: 0 }
                ]
              }
            }),
            { status: 200 }
          );
        }
        if (url.endsWith('/orders/create/adhoc')) {
          capturedAdhocPayload = JSON.parse(String(init?.body || '{}'));
          if (capturedAdhocPayload.order_id === 'FORCE_200_ERROR') {
            return new Response(
              JSON.stringify({ status_code: 422, message: 'Wrong Pickup location entered' }),
              { status: 200 }
            );
          }
          return new Response(JSON.stringify({ order_id: 777111, shipment_id: 777222 }), { status: 200 });
        }
        if (url.endsWith('/courier/assign/awb')) {
          return new Response(JSON.stringify({ awb_assign_status: 0 }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      }) as any;

      try {
        await shiprocketFulfillmentService.dispatchOrder(mockDbOrder.id, {});
        assert.strictEqual(capturedAdhocPayload.pickup_location, 'uk');
        assert.strictEqual(capturedAdhocPayload.billing_address, 'Near Noori Masjid, Richha');

        mockDbOrder.srShippingOrderId = null;
        mockDbOrder.srShipmentId = null;
        mockDbOrder.orderNumber = 'FORCE_200_ERROR';
        await assert.rejects(
          () => shiprocketFulfillmentService.dispatchOrder(mockDbOrder.id, {}),
          /Wrong Pickup location entered/i
        );
      } finally {
        mockDbOrder.orderNumber = 'ORD-SHIP-1001';
        ENV.SHIPROCKET_PICKUP_LOCATION = savedEnvLoc;
        ENV.SHIPROCKET_PICKUP_PINCODE = savedEnvPin;
      }
    });

    console.log(`\nALL ${passed}/${total} SHIPROCKET SHIPPING & TRACKING TESTS PASSED!\n`);
  } finally {
    globalThis.fetch = originalFetch;
    (prisma.order as any).findFirst = originalFindFirst;
    (prisma.order as any).update = originalUpdate;
    (prisma.product as any).findMany = originalProductFindMany;
  }
}

runTests().catch((err) => {
  console.error('\nShiprocket Shipping tests failed:', err);
  process.exit(1);
});

import assert from 'node:assert/strict';
import './setup.js';
import { SmsProviderFactory } from '../src/infrastructure/sms/sms-provider.factory.js';
import { MockSmsProvider } from '../src/infrastructure/sms/providers/mock.provider.js';
import { Fast2SmsProvider } from '../src/infrastructure/sms/providers/fast2sms.provider.js';
import { ISmsProvider, SendSmsOptions, SendSmsResult } from '../src/infrastructure/sms/sms.types.js';
import { buildEventMessage, SMS_TEMPLATES } from '../src/infrastructure/sms/templates/sms.templates.js';
import { smsService } from '../src/infrastructure/sms/sms.service.js';
import { otpService } from '../src/modules/otp/otp.service.js';
import { cache } from '../src/infrastructure/redis/cache.js';
import { RedisKeys } from '../src/infrastructure/redis/keys.js';
import { authService } from '../src/modules/auth/auth.service.js';

let passedTests = 0;
let totalTests = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  totalTests++;
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passedTests++;
  } catch (err: any) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.message}`);
    throw err;
  }
}

async function runAllTests() {
  console.log('\n--- 1. Testing SMS Provider Factory & Provider Independence ---');

  await test('Factory resolves MockSmsProvider when requested', () => {
    const provider = SmsProviderFactory.getProvider('mock');
    assert.ok(provider instanceof MockSmsProvider);
    assert.strictEqual(provider.name, 'mock');
  });

  await test('Factory resolves Fast2SmsProvider when requested', () => {
    const provider = SmsProviderFactory.getProvider('fast2sms');
    assert.ok(provider instanceof Fast2SmsProvider);
    assert.strictEqual(provider.name, 'fast2sms');
  });

  await test('Factory allows dynamic registration of future providers (e.g., Twilio/MSG91/AWS)', () => {
    class CustomProvider implements ISmsProvider {
      readonly name = 'custom_provider';
      async sendSms(options: SendSmsOptions): Promise<SendSmsResult> {
        return { success: true, provider: 'custom_provider', recipient: options.to, messageId: 'cust_123' };
      }
    }

    SmsProviderFactory.registerProvider('custom_provider', () => new CustomProvider());
    const registered = SmsProviderFactory.getProvider('custom_provider');
    assert.strictEqual(registered.name, 'custom_provider');
  });

  console.log('\n--- 2. Testing Fast2SMS Provider Adapter Contract ---');

  await test('Fast2SmsProvider validates and rejects invalid mobile numbers', async () => {
    const fast2sms = new Fast2SmsProvider();
    const result = await fast2sms.sendSms({
      to: '12345',
      message: 'Hello'
    });
    assert.strictEqual(result.success, false);
    assert.ok(result.error?.includes('10-digit'));
  });

  console.log('\n--- 3. Testing SMS Template Engine & Order Events ---');

  await test('Templates exist for all 8 documented order lifecycle events', () => {
    const events = [
      'order_placed',
      'payment_successful',
      'order_confirmed',
      'order_shipped',
      'out_for_delivery',
      'order_delivered',
      'order_cancelled',
      'refund_initiated'
    ];

    for (const evt of events) {
      assert.ok((SMS_TEMPLATES as any)[evt], `Missing template for ${evt}. Available: ${Object.keys(SMS_TEMPLATES).join(', ')}`);
    }
  });

  await test('buildEventMessage accurately interpolates variables into template', () => {
    const shippedMsg = buildEventMessage('order_shipped', {
      customerName: 'Aarav Sharma',
      orderNumber: 'ORD-98213',
      courierName: 'Delhivery',
      trackingNumber: 'DEL-88992211'
    });

    assert.ok(shippedMsg.includes('Dear Aarav Sharma'));
    assert.ok(shippedMsg.includes('ORD-98213'));
    assert.ok(shippedMsg.includes('Delhivery'));
    assert.ok(shippedMsg.includes('DEL-88992211'));

    const confirmedMsg = buildEventMessage('order_confirmed', {
      customerName: 'Aarav Sharma',
      orderNumber: 'ORD-98213',
      expectedDeliveryDate: '04 Dec 2026'
    });
    assert.ok(confirmedMsg.includes('04 Dec 2026'));
  });

  console.log('\n--- 4. Testing Idempotency & Deduplication in SmsService ---');

  await test('SmsService suppresses duplicate SMS with identical idempotency key', async () => {
    const testMobile = '9876543210';
    const testOrder = {
      orderId: 'test_order_dedup',
      orderNumber: 'ORD-TEST-001',
      orderAmount: 999,
      customerName: 'Test Customer',
      customerMobile: testMobile,
      paymentStatus: 'Pending'
    };

    // First send
    const res1 = await smsService.sendOrderEvent('order_placed', testOrder);
    assert.strictEqual(res1.success, true);

    // Second send with same key
    const res2 = await smsService.sendOrderEvent('order_placed', testOrder);
    assert.strictEqual(res2.success, true);
    assert.strictEqual(res2.provider, 'deduplicated');
  });

  console.log('\n--- 5. Testing Cryptographically Secure Hashed OTP System ---');

  const testMobile = '9123456789';
  const cleanDigits = '9123456789';

  // Clean test keys in cache
  await cache.del(RedisKeys.otpHash(cleanDigits));
  await cache.del(RedisKeys.otpCooldown(cleanDigits));
  await cache.del(RedisKeys.otpAttempts(cleanDigits));
  await cache.del(RedisKeys.otpRateLimitMobile(cleanDigits));

  let generatedOtp = '';

  await test('OTP is generated as a secure 6-digit number', async () => {
    const result = await otpService.requestOtp(testMobile);
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.expiresInSeconds, 300);
    assert.strictEqual(result.cooldownSeconds, 60);
    assert.ok(result.devOtp && /^\d{6}$/.test(result.devOtp));
    generatedOtp = result.devOtp;
  });

  await test('OTP is stored as SHA-256 hash in Redis, NEVER as plain text', async () => {
    const storedHash = await cache.get<string>(RedisKeys.otpHash(cleanDigits));
    assert.ok(storedHash, 'Hash must exist in Redis');
    assert.notStrictEqual(storedHash, generatedOtp, 'Stored value must NOT be plain text OTP');
    assert.strictEqual(storedHash?.length, 64, 'Stored value must be a 64-character SHA-256 hex string');
  });

  await test('Resend OTP enforces 60-second cooldown', async () => {
    await assert.rejects(
      async () => {
        await otpService.requestOtp(testMobile);
      },
      (err: any) => {
        assert.strictEqual(err.statusCode, 429);
        assert.ok(err.message.includes('Please wait'));
        return true;
      }
    );
  });

  await test('Rate limiter rejects excessive OTP requests for a single mobile number', async () => {
    // Clear cooldown to isolate rate limit test
    await cache.del(RedisKeys.otpCooldown(cleanDigits));

    // Artificially increment rate limit key past threshold
    const rateLimitKey = RedisKeys.otpRateLimitMobile(cleanDigits);
    await cache.set(rateLimitKey, '10', 3600);

    await assert.rejects(
      async () => {
        await otpService.requestOtp(testMobile);
      },
      (err: any) => {
        assert.strictEqual(err.statusCode, 429);
        assert.ok(err.message.includes('Too many OTP requests'));
        return true;
      }
    );

    // Reset rate limit key after test
    await cache.del(rateLimitKey);
  });

  await test('Verification with wrong OTP increments attempts and reports remaining count', async () => {
    // Re-issue fresh OTP
    await cache.del(RedisKeys.otpCooldown(cleanDigits));
    const req = await otpService.requestOtp(testMobile);
    const validOtp = req.devOtp!;

    await assert.rejects(
      async () => {
        await otpService.verifyOtp(testMobile, '000000');
      },
      (err: any) => {
        assert.strictEqual(err.statusCode, 400);
        assert.ok(err.message.includes('attempt(s) remaining'));
        return true;
      }
    );
  });

  await test('Exceeding 5 failed verification attempts invalidates OTP immediately', async () => {
    // Attempt remaining 4 failed guesses to reach 5
    for (let i = 0; i < 4; i++) {
      try {
        await otpService.verifyOtp(testMobile, '000000');
      } catch (e) {}
    }

    // Now OTP should be completely wiped from Redis
    const hashInRedis = await cache.get<string>(RedisKeys.otpHash(cleanDigits));
    assert.strictEqual(hashInRedis, null, 'OTP hash must be deleted after 5 failed attempts');

    // Any further verification must fail
    await assert.rejects(
      async () => {
        await otpService.verifyOtp(testMobile, generatedOtp);
      },
      (err: any) => {
        assert.strictEqual(err.statusCode, 400);
        assert.ok(err.message.includes('expired or was not requested'));
        return true;
      }
    );
  });

  await test('Successful OTP verification invalidates the OTP and prevents reuse', async () => {
    await cache.del(RedisKeys.otpCooldown(cleanDigits));
    const freshReq = await otpService.requestOtp(testMobile);
    const validOtp = freshReq.devOtp!;

    const verifyResult = await otpService.verifyOtp(testMobile, validOtp);
    assert.strictEqual(verifyResult, true);

    // Verify key was deleted
    const hashAfterSuccess = await cache.get<string>(RedisKeys.otpHash(cleanDigits));
    assert.strictEqual(hashAfterSuccess, null, 'OTP must be invalidated immediately upon successful verification');

    // Attempting to reuse same OTP must fail
    await assert.rejects(
      async () => {
        await otpService.verifyOtp(testMobile, validOtp);
      },
      (err: any) => {
        assert.strictEqual(err.statusCode, 400);
        return true;
      }
    );
  });

  console.log('\n--- 6. Testing AuthService Integration with OTP System ---');

  await test('AuthService verifyOtp delegates to OtpService and issues JWT token', async () => {
    await cache.del(RedisKeys.otpCooldown(cleanDigits));
    const authReq = await authService.requestOtp(testMobile);
    const otp = authReq.devOtp!;

    const authRes = await authService.verifyOtp(testMobile, otp);
    assert.ok(authRes.user, 'Must return user object');
    assert.ok(authRes.token, 'Must return signed JWT token');
    assert.ok(authRes.user.mobile.includes(cleanDigits));
  });

  console.log(`\n========================================`);
  console.log(`🎉 ALL ${passedTests}/${totalTests} TESTS PASSED SUCCESSFULLY!`);
  console.log(`========================================\n`);
}

runAllTests().catch(err => {
  console.error('\n❌ Test suite failed:', err);
  process.exit(1);
});

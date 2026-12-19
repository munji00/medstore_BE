import crypto from 'crypto';

/**
 * Generates Base64(HMAC-SHA256(rawBody, apiSecret)) per Shiprocket Checkout specification.
 */
export function signShiprocketPayload(rawBody: string | Buffer, apiSecret: string): string {
  if (!apiSecret) {
    throw new Error('SHIPROCKET_API_SECRET is not configured');
  }
  return crypto
    .createHmac('sha256', apiSecret)
    .update(rawBody)
    .digest('base64');
}

/**
 * Constant-time HMAC verification to prevent timing side-channel attacks.
 */
export function verifyShiprocketHmac(
  rawBody: string | Buffer,
  receivedSignature: string | undefined | null,
  apiSecret: string
): boolean {
  if (!receivedSignature || !apiSecret) {
    return false;
  }

  const expectedSignature = signShiprocketPayload(rawBody, apiSecret);
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  const receivedBuf = Buffer.from(receivedSignature.trim(), 'utf8');

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Generates deterministic SHA-256 hash of a raw webhook body for idempotency tracking.
 */
export function computePayloadHash(rawBody: string | Buffer): string {
  return crypto.createHash('sha256').update(rawBody).digest('hex');
}

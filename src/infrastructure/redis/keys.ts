export const RedisKeys = {
  product: (idOrSlug: string) => `catalog:product:${idOrSlug}`,
  productList: (params: string) => `catalog:products:list:${params}`,
  categories: () => 'catalog:categories:all',
  cart: (cartId: string) => `cart:${cartId}`,
  otp: (mobile: string) => `auth:otp:${mobile}`,
  otpHash: (mobile: string) => `auth:otp:hash:${mobile}`,
  otpCooldown: (mobile: string) => `auth:otp:cooldown:${mobile}`,
  otpAttempts: (mobile: string) => `auth:otp:attempts:${mobile}`,
  otpRateLimitMobile: (mobile: string) => `auth:otp:rl:mobile:${mobile}`,
  otpRateLimitIp: (ip: string) => `auth:otp:rl:ip:${ip}`,
  orderSmsDedup: (orderNumber: string, event: string) => `notif:sms:dedup:${orderNumber}:${event}`,
  shiprocketWebhookDedup: (deliveryKey: string) => `shiprocket:wh:dedup:${deliveryKey}`,
  shiprocketOrderLock: (orderId: string) => `shiprocket:order:lock:${orderId}`,
  shiprocketSession: (orderId: string) => `shiprocket:session:${orderId}`,
  pincodeDelivery: (pincode: string) => `shipping:pincode:${pincode}`,
  orderTracking: (orderNumber: string) => `order:track:${orderNumber}`
};

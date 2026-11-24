import { PricingService } from '../../src/modules/pricing/pricing.service.js';

describe('PricingService Unit Tests', () => {
  const service = new PricingService();

  test('calculates correct delivery fee below free threshold (₹500)', () => {
    const result = service.calculate(350, 0, false);
    expect(result.deliveryFee).toBe(40);
    expect(result.total).toBe(390);
    expect(result.amountNeededForFreeDelivery).toBe(150);
  });

  test('applies free delivery when subtotal >= ₹500', () => {
    const result = service.calculate(600, 0, false);
    expect(result.deliveryFee).toBe(0);
    expect(result.total).toBe(600);
    expect(result.amountNeededForFreeDelivery).toBe(0);
  });

  test('adds COD fee (₹49) when payment method is Cash on Delivery', () => {
    const result = service.calculate(600, 50, true);
    expect(result.codFee).toBe(49);
    expect(result.couponDiscount).toBe(50);
    expect(result.total).toBe(600 - 50 + 49);
  });
});

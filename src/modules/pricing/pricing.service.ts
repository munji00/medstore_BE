import { PricingCalculation } from './pricing.types.js';
import { store } from '../../db/store.js';

export class PricingService {
  calculate(subtotal: number, couponDiscount: number = 0, isCod: boolean = false): PricingCalculation {
    const freeDeliveryThreshold = store.settings.freeDeliveryThreshold;
    const deliveryFee = subtotal >= freeDeliveryThreshold || subtotal === 0 ? 0 : store.settings.defaultDeliveryFee;
    const codFee = isCod ? store.settings.codFee : 0;
    const total = Math.max(0, subtotal - couponDiscount + deliveryFee + codFee);
    const amountNeededForFreeDelivery = Math.max(0, freeDeliveryThreshold - subtotal);

    return {
      subtotal,
      deliveryFee,
      codFee,
      couponDiscount,
      total,
      freeDeliveryThreshold,
      amountNeededForFreeDelivery
    };
  }
}

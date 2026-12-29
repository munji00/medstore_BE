import { ShippingEstimate } from './shipping.types.js';
import { store } from '../../db/store.js';
import { ENV } from '../../config/env.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { shiprocketShippingClient } from './shiprocket-shipping.client.js';
import { logger } from '../../observability/logger.js';

function formatDateDisplay(daysToAdd: number): string {
  const date = new Date();
  date.setDate(date.getDate() + Math.max(1, daysToAdd));
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

export class ShippingService {
  async checkPincode(pincode: string, weightKg: number = 0.5, cod: boolean = true): Promise<ShippingEstimate> {
    const cleanPin = String(pincode || '').trim();
    const isValidPin = /^\d{6}$/.test(cleanPin);

    if (isValidPin && shiprocketShippingClient.isConfigured() && /^\d{6}$/.test(ENV.SHIPROCKET_PICKUP_PINCODE)) {
      const cacheKey = RedisKeys.courierServiceability(
        ENV.SHIPROCKET_PICKUP_PINCODE,
        cleanPin,
        String(weightKg),
        cod ? 1 : 0
      );
      const cached = await cache.get<ShippingEstimate>(cacheKey).catch(() => null);
      if (cached) return cached;

      try {
        const res = await shiprocketShippingClient.checkServiceability({
          pickupPostcode: ENV.SHIPROCKET_PICKUP_PINCODE,
          deliveryPostcode: cleanPin,
          weightKg,
          cod
        });

        const companies: any[] = res?.data?.available_courier_companies || [];
        if (companies.length > 0) {
          const sorted = [...companies].sort((a, b) => Number(a.rate || 0) - Number(b.rate || 0));
          const best = sorted[0];
          const estDays = Math.max(1, parseInt(String(best.estimated_delivery_days || '3'), 10) || 3);
          const estimate: ShippingEstimate = {
            pincode: cleanPin,
            isDeliverable: true,
            estimatedDays: estDays,
            expectedDeliveryDate: best.etd || formatDateDisplay(estDays),
            courier: best.courier_name || store.settings.defaultCourier || 'Shiprocket',
            deliveryFee: Number.isFinite(Number(best.rate)) ? Math.round(Number(best.rate)) : store.settings.defaultDeliveryFee,
            freeDeliveryThreshold: store.settings.freeDeliveryThreshold,
            codAvailable: companies.some((c) => Number(c.cod) === 1)
          };
          await cache.set(cacheKey, estimate, 3600).catch(() => {});
          return estimate;
        }
      } catch (err: any) {
        logger.warn(`[ShippingService] Live serviceability lookup failed for ${cleanPin}: ${err.message}`);
      }
    }

    return {
      pincode: cleanPin,
      isDeliverable: isValidPin,
      estimatedDays: 3,
      expectedDeliveryDate: formatDateDisplay(3),
      courier: store.settings.defaultCourier || 'Delhivery',
      deliveryFee: store.settings.defaultDeliveryFee,
      freeDeliveryThreshold: store.settings.freeDeliveryThreshold,
      codAvailable: true
    };
  }
}

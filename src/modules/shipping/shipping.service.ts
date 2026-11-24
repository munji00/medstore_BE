import { ShippingEstimate } from './shipping.types.js';
import { store } from '../../db/store.js';

export class ShippingService {
  async checkPincode(pincode: string): Promise<ShippingEstimate> {
    const isDeliverable = /^\d{6}$/.test(pincode);
    const date = new Date();
    date.setDate(date.getDate() + 3);

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const expectedDeliveryDate = `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;

    return {
      pincode,
      isDeliverable,
      estimatedDays: 3,
      expectedDeliveryDate,
      courier: store.settings.defaultCourier || 'Delhivery',
      deliveryFee: store.settings.defaultDeliveryFee,
      freeDeliveryThreshold: store.settings.freeDeliveryThreshold,
      codAvailable: true
    };
  }
}

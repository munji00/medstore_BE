import { Router, Request, Response } from 'express';
import { store } from '../db/store.js';

const router = Router();

// GET /api/v1/coupons
router.get('/', (req: Request, res: Response) => {
  const activeCoupons = store.coupons.filter(c => c.isActive && !c.isDeleted);
  res.json({ success: true, data: activeCoupons });
});

// POST /api/v1/coupons/apply
router.post('/apply', (req: Request, res: Response) => {
  const { code, cartSubtotal = 0 } = req.body;
  const cartId = (req.headers['x-cart-id'] as string) || 'guest_default';

  if (!code || typeof code !== 'string') {
    return res.status(400).json({ success: false, message: 'Please enter a coupon code.' });
  }

  const coupon = store.coupons.find(
    c => c.code.toUpperCase() === code.trim().toUpperCase() && c.isActive && !c.isDeleted
  );

  if (!coupon) {
    return res.status(404).json({ success: false, message: 'Invalid or expired coupon code.' });
  }

  const subtotal = Number(cartSubtotal);
  if (subtotal < coupon.minOrder) {
    return res.status(400).json({
      success: false,
      message: `Minimum order amount of Rs. ${coupon.minOrder} is required for this coupon.`
    });
  }

  let discount = 0;
  if (coupon.type === 'percentage') {
    discount = Math.round((subtotal * coupon.value) / 100);
    if (coupon.maxDiscount) {
      discount = Math.min(discount, coupon.maxDiscount);
    }
  } else if (coupon.type === 'flat') {
    discount = Math.min(coupon.value, subtotal);
  } else if (coupon.type === 'free_delivery') {
    discount = store.settings.defaultDeliveryFee;
  }

  // Update cart state
  let cart = store.carts.get(cartId);
  if (cart) {
    cart.couponCode = coupon.code;
  }

  res.json({
    success: true,
    message: `Coupon ${coupon.code} applied successfully!`,
    data: {
      code: coupon.code,
      discount,
      type: coupon.type,
      description: coupon.type === 'percentage' ? `${coupon.value}% off` : `Rs. ${coupon.value} off`
    }
  });
});

// DELETE /api/v1/coupons/apply
router.delete('/apply', (req: Request, res: Response) => {
  const cartId = (req.headers['x-cart-id'] as string) || 'guest_default';
  const cart = store.carts.get(cartId);
  if (cart) {
    cart.couponCode = undefined;
  }
  res.json({ success: true, message: 'Coupon removed.' });
});

export default router;

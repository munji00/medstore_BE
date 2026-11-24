import { Router, Request, Response } from 'express';
import { store } from '../db/store.js';
import { Cart } from '../db/types.js';

const router = Router();

function getOrCreateCart(cartId: string): Cart {
  let cart = store.carts.get(cartId);
  if (!cart) {
    cart = { id: cartId, items: [] };
    store.carts.set(cartId, cart);
  }
  return cart;
}

function calculateCartTotals(cart: Cart) {
  let subtotal = 0;
  const itemsWithDetails: any[] = [];

  for (const item of cart.items) {
    const product = store.products.find(p => p.id === item.productId);
    if (product && product.status === 'Published') {
      const price = product.price;
      const mrp = product.mrp;
      const itemTotal = price * item.quantity;
      subtotal += itemTotal;
      itemsWithDetails.push({
        productId: product.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand,
        price,
        mrp,
        quantity: item.quantity,
        stock: product.stock,
        image: product.primaryImage,
        isRxRequired: product.isRxRequired,
        isReturnable: product.isReturnable,
        itemTotal
      });
    }
  }

  // Delivery fee logic
  const isFreeDelivery = subtotal >= store.settings.freeDeliveryThreshold || subtotal === 0;
  let deliveryFee = isFreeDelivery ? 0 : store.settings.defaultDeliveryFee;

  // Coupon discount logic
  let couponDiscount = 0;
  let appliedCoupon: any = null;

  if (cart.couponCode) {
    const coupon = store.coupons.find(
      c => c.code.toUpperCase() === cart.couponCode?.toUpperCase() && c.isActive && !c.isDeleted
    );

    if (coupon) {
      if (subtotal >= coupon.minOrder) {
        appliedCoupon = coupon;
        if (coupon.type === 'percentage') {
          const discount = Math.round((subtotal * coupon.value) / 100);
          couponDiscount = coupon.maxDiscount ? Math.min(discount, coupon.maxDiscount) : discount;
        } else if (coupon.type === 'flat') {
          couponDiscount = Math.min(coupon.value, subtotal);
        } else if (coupon.type === 'free_delivery') {
          deliveryFee = 0;
          couponDiscount = store.settings.defaultDeliveryFee;
        }
      } else {
        // Minimum order not met, remove coupon
        cart.couponCode = undefined;
      }
    } else {
      cart.couponCode = undefined;
    }
  }

  const codFee = store.settings.codFee;
  const total = Math.max(0, subtotal - couponDiscount + deliveryFee);

  return {
    items: itemsWithDetails,
    subtotal,
    couponDiscount,
    couponCode: cart.couponCode,
    appliedCoupon,
    deliveryFee,
    codFee,
    total,
    freeDeliveryThreshold: store.settings.freeDeliveryThreshold
  };
}

// GET /api/v1/cart
router.get('/', (req: Request, res: Response) => {
  const cartId = (req.headers['x-cart-id'] as string) || 'guest_default';
  const cart = getOrCreateCart(cartId);
  const totals = calculateCartTotals(cart);
  res.json({ success: true, data: totals });
});

// POST /api/v1/cart/items
router.post('/items', (req: Request, res: Response) => {
  const cartId = (req.headers['x-cart-id'] as string) || 'guest_default';
  const { productId, quantity = 1 } = req.body;

  if (!productId) {
    return res.status(400).json({ success: false, message: 'Product ID is required.' });
  }

  const product = store.products.find(p => p.id === productId);
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found.' });
  }

  const cart = getOrCreateCart(cartId);
  const existingIndex = cart.items.findIndex(i => i.productId === productId);

  const newQty = parseInt(quantity, 10);

  if (newQty <= 0) {
    if (existingIndex > -1) {
      cart.items.splice(existingIndex, 1);
    }
  } else {
    // Check stock limit
    if (newQty > product.stock) {
      return res.status(400).json({
        success: false,
        message: `Only ${product.stock} units available in stock.`
      });
    }

    if (existingIndex > -1) {
      cart.items[existingIndex].quantity = newQty;
    } else {
      cart.items.push({ productId, quantity: newQty });
    }
  }

  const totals = calculateCartTotals(cart);
  res.json({ success: true, data: totals });
});

// DELETE /api/v1/cart/items/:productId
router.delete('/items/:productId', (req: Request, res: Response) => {
  const cartId = (req.headers['x-cart-id'] as string) || 'guest_default';
  const { productId } = req.params;

  const cart = getOrCreateCart(cartId);
  cart.items = cart.items.filter(i => i.productId !== productId);

  const totals = calculateCartTotals(cart);
  res.json({ success: true, data: totals });
});

// DELETE /api/v1/cart
router.delete('/', (req: Request, res: Response) => {
  const cartId = (req.headers['x-cart-id'] as string) || 'guest_default';
  const cart = getOrCreateCart(cartId);
  cart.items = [];
  cart.couponCode = undefined;
  const totals = calculateCartTotals(cart);
  res.json({ success: true, data: totals });
});

export default router;

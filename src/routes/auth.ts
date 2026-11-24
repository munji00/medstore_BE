import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { store } from '../db/store.js';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'medstore_secret_jwt_key_2026';

// POST /api/v1/auth/otp/request
router.post('/otp/request', (req: Request, res: Response) => {
  const { mobile } = req.body;

  if (!mobile || typeof mobile !== 'string') {
    return res.status(400).json({ success: false, message: 'Valid mobile number is required.' });
  }

  // Clean and validate Indian 10-digit mobile
  const digits = mobile.replace(/\D/g, '');
  const cleanMobile = digits.length > 10 ? digits.slice(-10) : digits;

  if (cleanMobile.length !== 10) {
    return res.status(400).json({ success: false, message: 'Please enter a valid 10-digit mobile number.' });
  }

  // As requested ("ignore otp"): return mock OTP 123456 for effortless verification
  res.json({
    success: true,
    message: 'OTP sent successfully to +91 ' + cleanMobile,
    devOtp: '123456'
  });
});

// POST /api/v1/auth/otp/verify
router.post('/otp/verify', (req: Request, res: Response) => {
  const { mobile, otp, guestCartId } = req.body;

  if (!mobile) {
    return res.status(400).json({ success: false, message: 'Mobile number is required.' });
  }

  const digits = mobile.replace(/\D/g, '');
  const cleanMobile = digits.length > 10 ? digits.slice(-10) : digits;

  // As requested ("ignore otp"): accept any OTP or demo code
  const fullMobile = `+91 ${cleanMobile}`;

  // Find or create user
  let user = store.users.find(u => u.mobile.replace(/\D/g, '').endsWith(cleanMobile));
  if (!user) {
    user = {
      id: `usr_${Date.now()}`,
      mobile: fullMobile,
      name: 'Customer',
      createdAt: new Date().toISOString()
    };
    store.users.push(user);

    // Provide default address for seamless checkout experience
    store.addresses.push({
      id: `addr_${Date.now()}`,
      userId: user.id,
      fullName: 'Customer Name',
      tag: 'Home',
      phone: fullMobile,
      addressLine: 'House 14, 2nd Cross, Indira Nagar',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560038',
      isDefault: true
    });
  }

  // Merge guest cart if provided
  if (guestCartId && store.carts.has(guestCartId)) {
    const guestCart = store.carts.get(guestCartId)!;
    let userCart = store.carts.get(user.id);
    if (!userCart) {
      userCart = { id: user.id, items: [] };
      store.carts.set(user.id, userCart);
    }

    for (const gItem of guestCart.items) {
      const existing = userCart.items.find(i => i.productId === gItem.productId);
      if (existing) {
        existing.quantity += gItem.quantity;
      } else {
        userCart.items.push({ ...gItem });
      }
    }
    if (guestCart.couponCode) {
      userCart.couponCode = guestCart.couponCode;
    }
  }

  // Issue token
  const token = jwt.sign({ id: user.id, mobile: user.mobile }, JWT_SECRET, { expiresIn: '30d' });

  res.json({
    success: true,
    data: {
      user,
      token
    }
  });
});

// GET /api/v1/auth/me
router.get('/me', (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: string };
    const user = store.users.find(u => u.id === decoded.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    res.json({ success: true, data: user });
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
});

export default router;

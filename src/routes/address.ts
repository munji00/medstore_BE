import { Router, Request, Response } from 'express';
import { store } from '../db/store.js';
import { Address } from '../db/types.js';

const router = Router();

// Middleware to extract user from header or dummy fallback
function getUserId(req: Request): string {
  const customId = req.headers['x-user-id'] as string;
  return customId || 'usr_1';
}

// GET /api/v1/me/addresses
router.get('/', (req: Request, res: Response) => {
  const userId = getUserId(req);
  const addresses = store.addresses.filter(a => a.userId === userId);
  res.json({ success: true, data: addresses });
});

// POST /api/v1/me/addresses
router.post('/', (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { fullName, tag = 'Home', phone, addressLine, city, state, pincode, isDefault } = req.body;

  if (!fullName || !phone || !addressLine || !city || !state || !pincode) {
    return res.status(400).json({ success: false, message: 'All address fields are required.' });
  }

  if (isDefault) {
    store.addresses.forEach(a => {
      if (a.userId === userId) a.isDefault = false;
    });
  }

  const newAddress: Address = {
    id: `addr_${Date.now()}`,
    userId,
    fullName,
    tag: tag as 'Home' | 'Work' | 'Other',
    phone,
    addressLine,
    city,
    state,
    pincode,
    isDefault: !!isDefault || store.addresses.filter(a => a.userId === userId).length === 0
  };

  store.addresses.push(newAddress);
  res.json({ success: true, data: newAddress });
});

export default router;

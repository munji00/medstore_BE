import dotenv from 'dotenv';
dotenv.config();

export const adminSeed = {
  id: 'admin_root',
  username: process.env.ADMIN_USERNAME || 'admin',
  password: process.env.ADMIN_PASSWORD || 'admin@medstore2026',
  email: process.env.ADMIN_EMAIL || 'admin@medstore.com',
  mobile: process.env.ADMIN_MOBILE || '+919999999999',
  role: 'ADMIN',
  name: 'System Admin'
};

import { ENV } from '../config/env.js';
import { openApiComponents } from './openapi.components.js';
import { storefrontOpenApiPaths } from './openapi.storefront.paths.js';
import { shiprocketOpenApiPaths } from './openapi.shiprocket.paths.js';
import { adminOpenApiPaths } from './openapi.admin.paths.js';

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'MedStore E-Commerce & Shiprocket Checkout API',
    version: '1.0.0',
    description:
      'Complete REST API documentation for MedStore storefront, authentication/OTP, orders, admin panel, and Shiprocket Checkout (Fastrr) custom platform integration.'
  },
  servers: [
    {
      url: `http://localhost:${ENV.PORT}`,
      description: 'Local Development Server'
    },
    ...(ENV.PUBLIC_ASSET_BASE_URL && !ENV.PUBLIC_ASSET_BASE_URL.includes('localhost')
      ? [{ url: ENV.PUBLIC_ASSET_BASE_URL, description: 'Configured Public Server' }]
      : [])
  ],
  tags: [
    { name: 'System', description: 'Health check and service status' },
    { name: 'Auth & OTP', description: 'Mobile OTP authentication (provider-agnostic SMS + Redis SHA-256 hash)' },
    { name: 'Users', description: 'Customer profile management' },
    { name: 'Catalog & Storefront', description: 'Products, categories, brands, variants, images, and search' },
    { name: 'Combos', description: 'Product pack bundles & combo pricing' },
    { name: 'Cart & Pricing', description: 'Shopping cart items, coupons, and fee calculation' },
    { name: 'Coupons', description: 'Promotional discounts & coupon validation' },
    { name: 'Wishlist', description: 'Customer wishlist management' },
    { name: 'Addresses & Shipping', description: 'Delivery addresses and pincode serviceability' },
    { name: 'Checkout & Orders', description: 'Native checkout, order tracking, cancellation, and GST invoices' },
    { name: 'Payments', description: 'Payment intent & verification' },
    { name: 'Returns & Refunds', description: 'Return requests and refund status updates' },
    { name: 'Reviews', description: 'Verified product reviews and helpful votes' },
    { name: 'Notifications', description: 'User notification history' },
    { name: 'Marketing', description: 'Promotional banners and announcement notices' },
    { name: 'Shiprocket Catalog', description: 'Catalog endpoints exposed for Shiprocket Checkout polling' },
    { name: 'Shiprocket Checkout', description: 'Server-side checkout token issuance and redirect verification' },
    { name: 'Shiprocket Webhooks', description: 'Idempotent order lifecycle webhook receiver' },
    { name: 'Shiprocket Admin', description: 'Manual catalog sync, remote order reconciliation, and Shiprocket refunds' },
    { name: 'Admin', description: 'Admin auth, settings, analytics, inventory, and audit logs' },
    { name: 'Admin Catalog', description: 'Admin product, category, combo, rating, CSV, and asset upload APIs' },
    { name: 'Admin Orders & Returns', description: 'Admin order and return request management' },
    { name: 'Admin Marketing', description: 'Admin coupons, banners, and notices management' }
  ],
  components: openApiComponents,
  paths: {
    ...storefrontOpenApiPaths,
    ...shiprocketOpenApiPaths,
    ...adminOpenApiPaths
  }
};

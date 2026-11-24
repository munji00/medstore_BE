# MedStore REST API Documentation

## Base URL
- Production: `http://localhost:5000/api/v1`
- Health check: `http://localhost:5000/api/health`

## Authentication
Authentication is session and Bearer JWT-based. Send the authorization header:
`Authorization: Bearer <token>` or session cookie.

## Main Endpoints

### Catalog & Search
- `GET /api/v1/products`: List products with pagination, search, category filter, stock filter, sorting
- `GET /api/v1/products/:idOrSlug`: Product details by slug or ID
- `GET /api/v1/categories`: List all categories with product counts
- `GET /api/v1/brands`: List all brands
- `GET /api/v1/search?q=query`: Full text search with suggestions

### Cart & Pricing
- `GET /api/v1/cart`: Retrieve cart with live pricing breakdown
- `POST /api/v1/cart/items`: Add item to cart
- `PATCH /api/v1/cart/items/:productId`: Update item quantity
- `DELETE /api/v1/cart/items/:productId`: Remove item from cart
- `POST /api/v1/cart/coupon`: Apply coupon code
- `DELETE /api/v1/cart/coupon`: Remove coupon

### Checkout & Orders
- `POST /api/v1/checkout/process`: Create confirmed order from cart
- `GET /api/v1/orders`: Get customer orders
- `GET /api/v1/orders/:idOrNumber`: Get order details & tracking timeline
- `POST /api/v1/orders/:idOrNumber/cancel`: Cancel order with wireframe A4 reasons & audit log
- `GET /api/v1/orders/:idOrNumber/invoice`: Get printable GST Tax Invoice details

### Admin & Operations
- `GET /api/v1/admin/settings`: View platform settings
- `PATCH /api/v1/admin/settings`: Update settings (COD fees, delivery thresholds)
- `GET /api/v1/admin/audit-logs`: View audit trail
- `POST /api/v1/products/:id/rating`: Rating override per wireframe A5
- `GET /api/v1/analytics/overview`: Dashboard metrics & charts

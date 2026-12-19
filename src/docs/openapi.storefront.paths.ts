export const storefrontOpenApiPaths = {
  '/api/health': {
    get: {
      tags: ['System'],
      summary: 'Service health check',
      responses: {
        '200': {
          description: 'Service is healthy',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  status: { type: 'string', example: 'ok' },
                  service: { type: 'string', example: 'medstore-backend-api' },
                  version: { type: 'string', example: '1.0.0' },
                  uptime: { type: 'number' },
                  timestamp: { type: 'string', format: 'date-time' }
                }
              }
            }
          }
        }
      }
    }
  },
  '/api/v1/auth/otp/request': {
    post: {
      tags: ['Auth & OTP'],
      summary: 'Request login OTP via SMS (provider-agnostic)',
      requestBody: {
        required: true,
        content: { 'application/json': { schema: { $ref: '#/components/schemas/OtpRequestBody' } } }
      },
      responses: {
        '200': { description: 'OTP sent successfully', content: { 'application/json': { schema: { $ref: '#/components/schemas/OtpSendResponse' } } } },
        '400': { description: 'Invalid mobile number' },
        '429': { description: 'Resend cooldown or hourly rate limit exceeded' }
      }
    }
  },
  '/api/v1/auth/otp/verify': {
    post: {
      tags: ['Auth & OTP'],
      summary: 'Verify OTP and authenticate customer (returns JWT)',
      requestBody: {
        required: true,
        content: { 'application/json': { schema: { $ref: '#/components/schemas/OtpVerifyBody' } } }
      },
      responses: {
        '200': { description: 'Authenticated user and JWT token' },
        '400': { description: 'Invalid, expired, or locked-out OTP' }
      }
    }
  },
  '/api/v1/auth/me': {
    get: {
      tags: ['Auth & OTP'],
      summary: 'Get authenticated user profile from JWT',
      security: [{ BearerAuth: [] }],
      responses: {
        '200': { description: 'Current user object' },
        '401': { description: 'Missing or invalid bearer token' }
      }
    }
  },
  '/api/v1/otp/send': {
    post: {
      tags: ['Auth & OTP'],
      summary: 'Send 6-digit SMS OTP',
      requestBody: {
        required: true,
        content: { 'application/json': { schema: { $ref: '#/components/schemas/OtpRequestBody' } } }
      },
      responses: {
        '200': { description: 'OTP sent', content: { 'application/json': { schema: { $ref: '#/components/schemas/OtpSendResponse' } } } },
        '429': { description: 'Cooldown or rate limit exceeded' }
      }
    }
  },
  '/api/v1/otp/verify': {
    post: {
      tags: ['Auth & OTP'],
      summary: 'Verify 6-digit SMS OTP',
      requestBody: {
        required: true,
        content: { 'application/json': { schema: { $ref: '#/components/schemas/OtpVerifyBody' } } }
      },
      responses: {
        '200': { description: 'OTP verified successfully' },
        '400': { description: 'Invalid/expired OTP or max attempts exceeded' }
      }
    }
  },
  '/api/v1/otp/resend': {
    post: {
      tags: ['Auth & OTP'],
      summary: 'Resend 6-digit SMS OTP (enforces 60s cooldown)',
      requestBody: {
        required: true,
        content: { 'application/json': { schema: { $ref: '#/components/schemas/OtpRequestBody' } } }
      },
      responses: {
        '200': { description: 'OTP re-sent' },
        '429': { description: 'Cooldown active or rate limit exceeded' }
      }
    }
  },
  '/api/v1/users/profile': {
    get: {
      tags: ['Users'],
      summary: 'Get user profile',
      security: [{ BearerAuth: [] }, { UserIdHeader: [] }],
      responses: { '200': { description: 'User profile data' } }
    },
    put: {
      tags: ['Users'],
      summary: 'Update user profile',
      security: [{ BearerAuth: [] }, { UserIdHeader: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                email: { type: 'string', format: 'email' }
              }
            }
          }
        }
      },
      responses: { '200': { description: 'Updated user profile' } }
    }
  },
  '/api/v1/products': {
    get: {
      tags: ['Catalog & Storefront'],
      summary: 'List products with search, filters, sorting, and pagination',
      parameters: [
        { name: 'search', in: 'query', schema: { type: 'string' } },
        { name: 'category', in: 'query', schema: { type: 'string' } },
        { name: 'dosageForm', in: 'query', schema: { type: 'string' } },
        { name: 'stock', in: 'query', schema: { type: 'string', enum: ['in_stock', 'out_of_stock'] } },
        { name: 'maxPrice', in: 'query', schema: { type: 'number' } },
        { name: 'sort', in: 'query', schema: { type: 'string', enum: ['price_asc', 'price_desc', 'rating_desc', 'newest'] } },
        { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
        { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } }
      ],
      responses: { '200': { description: 'Paginated products list' } }
    },
    post: {
      tags: ['Catalog & Storefront'],
      summary: 'Create product (storefront endpoint)',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Product' } } } },
      responses: { '201': { description: 'Product created' } }
    }
  },
  '/api/v1/products/{idOrSlug}': {
    get: {
      tags: ['Catalog & Storefront'],
      summary: 'Get single product detail by ID or slug',
      parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Product details with images, reviews, and combos' }, '404': { description: 'Product not found' } }
    }
  },
  '/api/v1/products/{id}/rating': {
    post: {
      tags: ['Catalog & Storefront'],
      summary: 'Update product rating override with audit log',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['newRating', 'internalReason'],
              properties: {
                newRating: { type: 'number', minimum: 1, maximum: 5 },
                reviewMessage: { type: 'string' },
                dummyUserName: { type: 'string' },
                labelShown: { type: 'string' },
                internalReason: { type: 'string' }
              }
            }
          }
        }
      },
      responses: { '200': { description: 'Rating updated' } }
    }
  },
  '/api/v1/categories': {
    get: {
      tags: ['Catalog & Storefront'],
      summary: 'List all categories',
      parameters: [{ name: 'includeHidden', in: 'query', schema: { type: 'boolean', default: false } }],
      responses: { '200': { description: 'Category list' } }
    },
    post: {
      tags: ['Catalog & Storefront'],
      summary: 'Create category',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Category' } } } },
      responses: { '201': { description: 'Category created' } }
    }
  },
  '/api/v1/categories/{id}': {
    get: {
      tags: ['Catalog & Storefront'],
      summary: 'Get category by ID or slug',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Category detail' } }
    },
    put: {
      tags: ['Catalog & Storefront'],
      summary: 'Update category',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Category' } } } },
      responses: { '200': { description: 'Category updated' } }
    },
    delete: {
      tags: ['Catalog & Storefront'],
      summary: 'Delete category',
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        { name: 'reassignTo', in: 'query', schema: { type: 'string' } }
      ],
      responses: { '200': { description: 'Category deleted' } }
    }
  },
  '/api/v1/brands': {
    get: { tags: ['Catalog & Storefront'], summary: 'List all brands', responses: { '200': { description: 'Brand list' } } }
  },
  '/api/v1/product-variants/product/{productId}': {
    get: {
      tags: ['Catalog & Storefront'],
      summary: 'Get product variants',
      parameters: [{ name: 'productId', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Variant list' } }
    }
  },
  '/api/v1/product-images/product/{productId}': {
    get: {
      tags: ['Catalog & Storefront'],
      summary: 'Get product images',
      parameters: [{ name: 'productId', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Image list' } }
    }
  },
  '/api/v1/combos': {
    get: {
      tags: ['Combos'],
      summary: 'List product combos',
      parameters: [
        { name: 'productId', in: 'query', schema: { type: 'string' } },
        { name: 'isActive', in: 'query', schema: { type: 'boolean' } },
        { name: 'search', in: 'query', schema: { type: 'string' } }
      ],
      responses: { '200': { description: 'List of combos' } }
    },
    post: {
      tags: ['Combos'],
      summary: 'Create product combo',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductCombo' } } } },
      responses: { '201': { description: 'Combo created' } }
    }
  },
  '/api/v1/combos/{id}': {
    get: {
      tags: ['Combos'],
      summary: 'Get combo by ID',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Combo details' } }
    },
    put: {
      tags: ['Combos'],
      summary: 'Update combo',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductCombo' } } } },
      responses: { '200': { description: 'Combo updated' } }
    },
    delete: {
      tags: ['Combos'],
      summary: 'Delete combo',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Combo deleted' } }
    }
  },
  '/api/v1/search': {
    get: {
      tags: ['Catalog & Storefront'],
      summary: 'Search products by keyword',
      parameters: [{ name: 'q', in: 'query', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Matching products' } }
    }
  },
  '/api/v1/search/suggestions': {
    get: {
      tags: ['Catalog & Storefront'],
      summary: 'Autocomplete search suggestions',
      parameters: [{ name: 'q', in: 'query', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Suggestion list' } }
    }
  },
  '/api/v1/cart': {
    get: {
      tags: ['Cart & Pricing'],
      summary: 'Get active cart summary',
      security: [{ CartIdHeader: [] }],
      parameters: [{ name: 'isCod', in: 'query', schema: { type: 'boolean', default: false } }],
      responses: { '200': { description: 'Cart summary with items, discounts, and totals' } }
    }
  },
  '/api/v1/cart/items': {
    post: {
      tags: ['Cart & Pricing'],
      summary: 'Add product or combo to cart',
      security: [{ CartIdHeader: [] }],
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CartAddItemBody' } } } },
      responses: { '200': { description: 'Updated cart' } }
    }
  },
  '/api/v1/cart/items/{productId}': {
    patch: {
      tags: ['Cart & Pricing'],
      summary: 'Update cart item quantity',
      security: [{ CartIdHeader: [] }],
      parameters: [{ name: 'productId', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['quantity'],
              properties: { quantity: { type: 'integer', minimum: 0 }, comboId: { type: 'string' } }
            }
          }
        }
      },
      responses: { '200': { description: 'Updated cart' } }
    },
    delete: {
      tags: ['Cart & Pricing'],
      summary: 'Remove item from cart',
      security: [{ CartIdHeader: [] }],
      parameters: [
        { name: 'productId', in: 'path', required: true, schema: { type: 'string' } },
        { name: 'comboId', in: 'query', schema: { type: 'string' } }
      ],
      responses: { '200': { description: 'Updated cart' } }
    }
  },
  '/api/v1/cart/coupon': {
    post: {
      tags: ['Cart & Pricing'],
      summary: 'Apply coupon to cart',
      security: [{ CartIdHeader: [] }],
      requestBody: {
        required: true,
        content: { 'application/json': { schema: { type: 'object', required: ['code'], properties: { code: { type: 'string' } } } } }
      },
      responses: { '200': { description: 'Coupon applied' }, '400': { description: 'Invalid or ineligible coupon' } }
    },
    delete: {
      tags: ['Cart & Pricing'],
      summary: 'Remove applied coupon from cart',
      security: [{ CartIdHeader: [] }],
      responses: { '200': { description: 'Coupon removed' } }
    }
  },
  '/api/v1/cart/clear': {
    delete: {
      tags: ['Cart & Pricing'],
      summary: 'Clear all items from cart',
      security: [{ CartIdHeader: [] }],
      responses: { '200': { description: 'Cart cleared' } }
    }
  },
  '/api/v1/pricing/calculate': {
    post: {
      tags: ['Cart & Pricing'],
      summary: 'Calculate delivery fee, COD fee, and total breakdown',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                subtotal: { type: 'number', example: 799 },
                couponDiscount: { type: 'number', example: 50 },
                isCod: { type: 'boolean', example: false }
              }
            }
          }
        }
      },
      responses: { '200': { description: 'Pricing breakdown' } }
    }
  },
  '/api/v1/coupons': {
    get: { tags: ['Coupons'], summary: 'List active coupons', responses: { '200': { description: 'Coupon list' } } },
    post: {
      tags: ['Coupons'],
      summary: 'Create coupon',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CouponCreateBody' } } } },
      responses: { '201': { description: 'Coupon created' } }
    }
  },
  '/api/v1/coupons/validate': {
    post: {
      tags: ['Coupons'],
      summary: 'Validate coupon against cart amount',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['code', 'cartAmount'],
              properties: { code: { type: 'string' }, cartAmount: { type: 'number' } }
            }
          }
        }
      },
      responses: { '200': { description: 'Coupon validation result' } }
    }
  },
  '/api/v1/coupons/{id}/toggle': {
    patch: {
      tags: ['Coupons'],
      summary: 'Toggle coupon active state',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Toggled coupon' } }
    }
  },
  '/api/v1/wishlist': {
    get: {
      tags: ['Wishlist'],
      summary: 'Get user wishlist products',
      security: [{ BearerAuth: [] }],
      responses: { '200': { description: 'Wishlist products' } }
    }
  },
  '/api/v1/wishlist/toggle': {
    post: {
      tags: ['Wishlist'],
      summary: 'Toggle product in wishlist',
      security: [{ BearerAuth: [] }],
      requestBody: {
        required: true,
        content: { 'application/json': { schema: { type: 'object', required: ['productId'], properties: { productId: { type: 'string' } } } } }
      },
      responses: { '200': { description: 'Wishlist toggle status' } }
    }
  },
  '/api/v1/addresses': {
    get: { tags: ['Addresses & Shipping'], summary: 'List user delivery addresses', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Address list' } } },
    post: {
      tags: ['Addresses & Shipping'],
      summary: 'Create delivery address',
      security: [{ BearerAuth: [] }],
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/AddressBody' } } } },
      responses: { '201': { description: 'Address created' } }
    }
  },
  '/api/v1/addresses/{id}': {
    patch: {
      tags: ['Addresses & Shipping'],
      summary: 'Update delivery address',
      security: [{ BearerAuth: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/AddressBody' } } } },
      responses: { '200': { description: 'Address updated' } }
    },
    delete: {
      tags: ['Addresses & Shipping'],
      summary: 'Delete delivery address',
      security: [{ BearerAuth: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Address deleted' } }
    }
  },
  '/api/v1/shipping/check-pincode/{pincode}': {
    get: {
      tags: ['Addresses & Shipping'],
      summary: 'Check delivery serviceability & EDD by 6-digit pincode',
      parameters: [{ name: 'pincode', in: 'path', required: true, schema: { type: 'string', example: '560001' } }],
      responses: { '200': { description: 'Serviceability and expected delivery date' } }
    }
  },
  '/api/v1/checkout/process': {
    post: {
      tags: ['Checkout & Orders'],
      summary: 'Process native fallback checkout and place order',
      security: [{ BearerAuth: [] }, { CartIdHeader: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['cartId', 'addressId', 'paymentMethod'],
              properties: {
                cartId: { type: 'string' },
                addressId: { type: 'string' },
                paymentMethod: { type: 'string', enum: ['UPI', 'Card', 'Netbanking', 'Cash on delivery'] }
              }
            }
          }
        }
      },
      responses: { '201': { description: 'Order created successfully' }, '400': { description: 'Empty cart or validation error' } }
    }
  },
  '/api/v1/orders': {
    get: {
      tags: ['Checkout & Orders'],
      summary: 'List orders for user or all orders',
      security: [{ BearerAuth: [] }],
      parameters: [
        { name: 'all', in: 'query', schema: { type: 'boolean' } },
        { name: 'status', in: 'query', schema: { type: 'string' } }
      ],
      responses: { '200': { description: 'Orders list' } }
    }
  },
  '/api/v1/orders/{idOrNumber}': {
    get: {
      tags: ['Checkout & Orders'],
      summary: 'Get order details and live tracking timeline',
      parameters: [{ name: 'idOrNumber', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Order detail' }, '404': { description: 'Order not found' } }
    }
  },
  '/api/v1/orders/{idOrNumber}/cancel': {
    post: {
      tags: ['Checkout & Orders'],
      summary: 'Cancel an order before shipment',
      parameters: [{ name: 'idOrNumber', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['reason'],
              properties: {
                reason: { type: 'string' },
                notifyCustomer: { type: 'boolean', default: true },
                restockInventory: { type: 'boolean', default: true }
              }
            }
          }
        }
      },
      responses: { '200': { description: 'Order cancelled' }, '400': { description: 'Order cannot be cancelled' } }
    }
  },
  '/api/v1/orders/{idOrNumber}/invoice': {
    get: {
      tags: ['Checkout & Orders'],
      summary: 'Get GST invoice data for order',
      parameters: [{ name: 'idOrNumber', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'GST invoice breakdown' } }
    }
  },
  '/api/v1/payments/create-intent': {
    post: {
      tags: ['Payments'],
      summary: 'Create payment intent',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { amount: { type: 'number' }, orderId: { type: 'string' } } } } } },
      responses: { '200': { description: 'Payment intent details' } }
    }
  },
  '/api/v1/payments/verify': {
    post: {
      tags: ['Payments'],
      summary: 'Verify payment signature',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } },
      responses: { '200': { description: 'Payment verified' } }
    }
  },
  '/api/v1/refunds': {
    get: { tags: ['Returns & Refunds'], summary: 'List return / refund requests', responses: { '200': { description: 'Return request list' } } },
    post: {
      tags: ['Returns & Refunds'],
      summary: 'Submit return or replacement request',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['orderId', 'orderNumber', 'customerName', 'customerMobile', 'productId', 'productName', 'type', 'reason'],
              properties: {
                orderId: { type: 'string' },
                orderNumber: { type: 'string' },
                customerName: { type: 'string' },
                customerMobile: { type: 'string' },
                productId: { type: 'string' },
                productName: { type: 'string' },
                type: { type: 'string', enum: ['Return', 'Replacement'] },
                reason: { type: 'string' },
                refundMethod: { type: 'string', enum: ['Source', 'Bank', 'StoreCredit'] }
              }
            }
          }
        }
      },
      responses: { '201': { description: 'Return request created' } }
    }
  },
  '/api/v1/refunds/{id}/status': {
    patch: {
      tags: ['Returns & Refunds'],
      summary: 'Update return request status',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['status'],
              properties: {
                status: { type: 'string', enum: ['Requested', 'Approved', 'Picked up', 'Inspected', 'Refund issued', 'Rejected'] },
                rejectionReason: { type: 'string' }
              }
            }
          }
        }
      },
      responses: { '200': { description: 'Return status updated' } }
    }
  },
  '/api/v1/returns': {
    get: { tags: ['Returns & Refunds'], summary: 'List return requests (alias for /refunds)', responses: { '200': { description: 'Return request list' } } },
    post: { tags: ['Returns & Refunds'], summary: 'Create return request (alias for /refunds)', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } }, responses: { '201': { description: 'Return request created' } } }
  },
  '/api/v1/reviews/product/{productId}': {
    get: {
      tags: ['Reviews'],
      summary: 'Get reviews for product',
      parameters: [{ name: 'productId', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Product reviews' } }
    }
  },
  '/api/v1/reviews': {
    post: {
      tags: ['Reviews'],
      summary: 'Create product review',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['productId', 'userName', 'rating', 'text'],
              properties: {
                productId: { type: 'string' },
                userName: { type: 'string' },
                rating: { type: 'integer', minimum: 1, maximum: 5 },
                title: { type: 'string' },
                text: { type: 'string' }
              }
            }
          }
        }
      },
      responses: { '201': { description: 'Review created' } }
    }
  },
  '/api/v1/reviews/{id}/helpful': {
    post: {
      tags: ['Reviews'],
      summary: 'Increment review helpful vote count',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Updated review' } }
    }
  },
  '/api/v1/notifications': {
    get: { tags: ['Notifications'], summary: 'Get user notifications', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Notifications list' } } }
  },
  '/api/v1/banners': {
    get: { tags: ['Marketing'], summary: 'Get active promotional banners', responses: { '200': { description: 'Banner list' } } }
  },
  '/api/v1/notices': {
    get: { tags: ['Marketing'], summary: 'Get active announcement notices', responses: { '200': { description: 'Notice list' } } }
  }
};

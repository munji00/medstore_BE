export const openApiComponents = {
  securitySchemes: {
    BearerAuth: {
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'Customer or Admin JWT session token'
    },
    CartIdHeader: {
      type: 'apiKey',
      in: 'header',
      name: 'x-cart-id',
      description: 'Anonymous or authenticated shopping cart identifier'
    },
    UserIdHeader: {
      type: 'apiKey',
      in: 'header',
      name: 'x-user-id',
      description: 'Optional user ID header for guest-to-user context'
    },
    ShiprocketApiKey: {
      type: 'apiKey',
      in: 'header',
      name: 'X-Api-Key',
      description: 'Shiprocket Checkout merchant API key'
    },
    ShiprocketHmac: {
      type: 'apiKey',
      in: 'header',
      name: 'X-Api-HMAC-SHA256',
      description: 'Base64(HMAC-SHA256(rawBody, SHIPROCKET_API_SECRET))'
    }
  },
  schemas: {
    ApiSuccessResponse: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        message: { type: 'string', example: 'OK' },
        data: { nullable: true }
      }
    },
    ApiErrorResponse: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        message: { type: 'string', example: 'Validation failed' },
        code: { type: 'string', example: 'INVALID_INPUT' }
      }
    },
    OtpRequestBody: {
      type: 'object',
      required: ['mobile'],
      properties: {
        mobile: { type: 'string', example: '9876543210', description: '10-digit Indian mobile number (optional +91 prefix)' }
      }
    },
    OtpVerifyBody: {
      type: 'object',
      required: ['mobile', 'otp'],
      properties: {
        mobile: { type: 'string', example: '9876543210' },
        otp: { type: 'string', example: '482910', minLength: 6, maxLength: 6 },
        guestCartId: { type: 'string', example: 'cart_abc123' }
      }
    },
    OtpSendResponse: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        mobile: { type: 'string', example: '+91 9876543210' },
        expiresInSeconds: { type: 'integer', example: 300 },
        cooldownSeconds: { type: 'integer', example: 60 },
        message: { type: 'string', example: 'OTP sent successfully to +91 9876543210' },
        devOtp: { type: 'string', nullable: true, description: 'Returned only when NODE_ENV != production and mock SMS provider is active' }
      }
    },
    Product: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        slug: { type: 'string' },
        sku: { type: 'string' },
        name: { type: 'string' },
        shortBenefit: { type: 'string' },
        keyBenefits: { type: 'array', maxItems: 3, items: { type: 'string' } },
        category: { type: 'string' },
        categoryId: { type: 'string' },
        dosageForm: { type: 'string' },
        brand: { type: 'string' },
        manufacturer: { type: 'string' },
        packSize: { type: 'string' },
        mrp: { type: 'number' },
        price: { type: 'number' },
        discountPercent: { type: 'number' },
        rating: { type: 'number' },
        reviewCount: { type: 'integer' },
        stock: { type: 'integer' },
        isRxRequired: { type: 'boolean' },
        isReturnable: { type: 'boolean' },
        returnDays: { type: 'integer' },
        status: { type: 'string', enum: ['Published', 'Draft', 'Hidden'] },
        primaryImage: { type: 'string' },
        secondaryImage: { type: 'string' },
        galleryImages: { type: 'array', items: { type: 'string' } },
        combos: { type: 'array', items: { $ref: '#/components/schemas/ProductCombo' } }
      }
    },
    ProductCombo: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        productId: { type: 'string' },
        name: { type: 'string', example: 'Pack of 2' },
        quantity: { type: 'integer', example: 2 },
        price: { type: 'number', example: 899 },
        mrp: { type: 'number', nullable: true, example: 1198 },
        image: { type: 'string', nullable: true },
        badge: { type: 'string', nullable: true, example: 'Best Value' },
        sortOrder: { type: 'integer', example: 0 },
        isActive: { type: 'boolean', example: true }
      }
    },
    Category: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        slug: { type: 'string' },
        description: { type: 'string', nullable: true },
        imageUrl: { type: 'string', nullable: true },
        sortOrder: { type: 'integer' },
        isActive: { type: 'boolean' },
        count: { type: 'integer' }
      }
    },
    CartAddItemBody: {
      type: 'object',
      required: ['productId', 'quantity'],
      properties: {
        productId: { type: 'string' },
        quantity: { type: 'integer', minimum: 1, default: 1 },
        comboId: { type: 'string', nullable: true }
      }
    },
    AddressBody: {
      type: 'object',
      required: ['fullName', 'phone', 'addressLine', 'city', 'state', 'pincode'],
      properties: {
        fullName: { type: 'string', example: 'Mohd Umair' },
        tag: { type: 'string', enum: ['Home', 'Work', 'Other'], default: 'Home' },
        phone: { type: 'string', example: '+91 9876543210' },
        addressLine: { type: 'string', example: 'Flat 402, Green Valley Apartments' },
        city: { type: 'string', example: 'Bengaluru' },
        state: { type: 'string', example: 'Karnataka' },
        pincode: { type: 'string', example: '560001' },
        isDefault: { type: 'boolean', default: true }
      }
    },
    CouponCreateBody: {
      type: 'object',
      required: ['code', 'type', 'value'],
      properties: {
        code: { type: 'string', example: 'WELCOME50' },
        type: { type: 'string', enum: ['percentage', 'flat', 'free_delivery'] },
        value: { type: 'number', example: 50 },
        maxDiscount: { type: 'number', nullable: true },
        minOrder: { type: 'number', default: 0 },
        scope: { type: 'string', enum: ['all', 'category', 'products'], default: 'all' },
        startsAt: { type: 'string', format: 'date-time' },
        endsAt: { type: 'string', format: 'date-time' },
        usageLimit: { type: 'integer', default: 100 },
        perUserLimit: { type: 'integer', default: 1 },
        isActive: { type: 'boolean', default: true }
      }
    },
    ShiprocketCatalogVariant: {
      type: 'object',
      properties: {
        id: { type: 'integer', format: 'int64', example: 808950810 },
        title: { type: 'string', example: 'Pack of 1 (500 ml)' },
        price: { type: 'string', example: '499.00' },
        compare_at_price: { type: 'string', example: '599.00' },
        sku: { type: 'string', example: 'MED-SR-001' },
        quantity: { type: 'integer', example: 42 },
        created_at: { type: 'string', format: 'date-time' },
        updated_at: { type: 'string', format: 'date-time' },
        taxable: { type: 'boolean', example: true },
        grams: { type: 'integer', example: 500 },
        weight: { type: 'number', example: 500 },
        weight_unit: { type: 'string', example: 'ml' },
        image: {
          type: 'object',
          properties: { src: { type: 'string', format: 'uri' } }
        },
        option_values: {
          type: 'object',
          additionalProperties: { type: 'string' }
        }
      }
    },
    ShiprocketCatalogProduct: {
      type: 'object',
      properties: {
        id: { type: 'integer', format: 'int64', example: 632910392 },
        title: { type: 'string' },
        body_html: { type: 'string' },
        vendor: { type: 'string' },
        product_type: { type: 'string' },
        created_at: { type: 'string', format: 'date-time' },
        handle: { type: 'string' },
        updated_at: { type: 'string', format: 'date-time' },
        tags: { type: 'string' },
        status: { type: 'string', enum: ['active', 'draft', 'archived'] },
        image: {
          type: 'object',
          properties: { src: { type: 'string', format: 'uri' } }
        },
        options: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              values: { type: 'array', items: { type: 'string' } }
            }
          }
        },
        variants: {
          type: 'array',
          items: { $ref: '#/components/schemas/ShiprocketCatalogVariant' }
        }
      }
    },
    ShiprocketCatalogCollection: {
      type: 'object',
      properties: {
        id: { type: 'integer', format: 'int64', example: 482865238 },
        title: { type: 'string' },
        body_html: { type: 'string' },
        handle: { type: 'string' },
        image: {
          type: 'object',
          properties: { src: { type: 'string', format: 'uri' } }
        },
        created_at: { type: 'string', format: 'date-time' },
        updated_at: { type: 'string', format: 'date-time' }
      }
    },
    ShiprocketCheckoutTokenRequest: {
      type: 'object',
      description: 'Optional direct Buy Now product fields; if omitted, uses the active server-side cart via x-cart-id.',
      properties: {
        productId: { type: 'string', description: 'Optional product ID for Buy Now' },
        comboId: { type: 'string', description: 'Optional combo ID for Buy Now pack bundle' },
        quantity: { type: 'integer', minimum: 1, default: 1 },
        redirectUrl: { type: 'string', format: 'uri', example: 'http://localhost:3000/checkout/shiprocket-return' }
      }
    },
    ShiprocketOrderWebhookPayload: {
      type: 'object',
      required: ['order_id', 'status'],
      properties: {
        order_id: { type: 'string', example: '686233cd1ff136306c2bf410' },
        status: { type: 'string', enum: ['CREATED', 'INITIATED', 'FAILED', 'SUCCESS'] },
        source: { type: 'string', example: 'm-web' },
        phone: { type: 'string', example: '9876543210' },
        email: { type: 'string', nullable: true },
        shipping_plan: { type: 'string', example: 'Express' },
        shipping_charges: { type: 'number', example: 0 },
        cod_charges: { type: 'number', nullable: true },
        rto_prediction: { type: 'string', example: 'low' },
        edd: { type: 'string', example: '2026-12-25' },
        payment_type: { type: 'string', enum: ['CASH_ON_DELIVERY', 'PREPAID'] },
        payment_status: { type: 'string', enum: ['Pending', 'Success', 'Failed'] },
        subtotal_price: { type: 'number', example: 998 },
        total_discount: { type: 'number', example: 50 },
        coupon_discount: { type: 'number', example: 50 },
        prepaid_discount: { type: 'number', nullable: true },
        total_amount_payable: { type: 'number', example: 948 },
        platform_order_id: { type: 'string' },
        fastrr_order_id: { type: 'string' },
        cart_data: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  variant_id: { type: 'string' },
                  quantity: { type: 'integer' }
                }
              }
            }
          }
        },
        shipping_address: { type: 'object' },
        billing_address: { type: 'object' },
        payments: { type: 'array', items: { type: 'object' } }
      }
    },
    ShiprocketRefundRequest: {
      type: 'object',
      required: ['orderId', 'amount'],
      properties: {
        orderId: { type: 'string', description: 'Internal order ID, orderNumber, shiprocketOrderId, or fastrrOrderId' },
        amount: { type: 'number', minimum: 0.01, example: 499 },
        reason: { type: 'string', example: 'Customer cancelled order' },
        idempotencyKey: { type: 'string' }
      }
    }
  }
};

export const shiprocketOpenApiPaths = {
  '/catalog/products': {
    get: {
      tags: ['Shiprocket Catalog'],
      summary: 'Fetch paginated product catalog (called by Shiprocket)',
      description: 'Returns active products formatted for Shiprocket Checkout catalog ingestion with unique long-integer IDs and at least one variant per product.',
      parameters: [
        { name: 'page', in: 'query', schema: { type: 'integer', default: 1, minimum: 1 } },
        { name: 'limit', in: 'query', schema: { type: 'integer', default: 100, minimum: 1, maximum: 250 } }
      ],
      responses: {
        '200': {
          description: 'Paginated Shiprocket product list',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  data: {
                    type: 'object',
                    properties: {
                      total: { type: 'integer' },
                      products: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/ShiprocketCatalogProduct' }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  },
  '/catalog/collections': {
    get: {
      tags: ['Shiprocket Catalog'],
      summary: 'Fetch paginated collections / categories (called by Shiprocket)',
      parameters: [
        { name: 'page', in: 'query', schema: { type: 'integer', default: 1, minimum: 1 } },
        { name: 'limit', in: 'query', schema: { type: 'integer', default: 100, minimum: 1, maximum: 250 } }
      ],
      responses: {
        '200': {
          description: 'Paginated Shiprocket collections list',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  data: {
                    type: 'object',
                    properties: {
                      total: { type: 'integer' },
                      collections: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/ShiprocketCatalogCollection' }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  },
  '/catalog/collection-products': {
    get: {
      tags: ['Shiprocket Catalog'],
      summary: 'Fetch paginated products belonging to a collection (called by Shiprocket)',
      parameters: [
        { name: 'collection_id', in: 'query', required: true, schema: { type: 'string' }, description: 'Numeric shiprocketCollectionId, internal category ID, or category slug' },
        { name: 'page', in: 'query', schema: { type: 'integer', default: 1, minimum: 1 } },
        { name: 'limit', in: 'query', schema: { type: 'integer', default: 100, minimum: 1, maximum: 250 } }
      ],
      responses: {
        '200': {
          description: 'Collection products response',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  data: {
                    type: 'object',
                    properties: {
                      total: { type: 'integer' },
                      products: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/ShiprocketCatalogProduct' }
                      }
                    }
                  }
                }
              }
            }
          }
        },
        '400': { description: 'Missing collection_id parameter' }
      }
    }
  },
  '/webhooks/shiprocket': {
    post: {
      tags: ['Shiprocket Webhooks'],
      summary: 'Receive Shiprocket Checkout order webhook',
      description: 'Idempotently ingests Shiprocket order lifecycle events (CREATED, INITIATED, FAILED, SUCCESS), verifies optional HMAC / Order Details API, deducts stock atomically on SUCCESS, and returns 200 rapidly.',
      parameters: [
        { name: 'X-Api-HMAC-SHA256', in: 'header', required: false, schema: { type: 'string' }, description: 'Optional Base64 HMAC-SHA256 signature of raw request body' }
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ShiprocketOrderWebhookPayload' }
          }
        }
      },
      responses: {
        '200': {
          description: 'Webhook accepted / deduplicated',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  ok: { type: 'boolean', example: true },
                  duplicate: { type: 'boolean', example: false },
                  deliveryKey: { type: 'string' }
                }
              }
            }
          }
        },
        '400': { description: 'Missing order_id in payload' },
        '401': { description: 'Invalid HMAC signature' }
      }
    }
  },
  '/api/v1/shiprocket/config': {
    get: {
      tags: ['Shiprocket Checkout'],
      summary: 'Get public Shiprocket UI script/CSS configuration',
      description: 'Returns non-secret environment mode (staging/production) and asset URLs for loading HeadlessCheckout.',
      responses: {
        '200': {
          description: 'Public Shiprocket UI config',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiSuccessResponse' } } }
        }
      }
    }
  },
  '/api/v1/shiprocket/checkout-token': {
    post: {
      tags: ['Shiprocket Checkout'],
      summary: 'Create server-verified Shiprocket checkout access token',
      description: 'Builds checkout payload exclusively from server-side cart/DB state (never trusting frontend prices) and returns token for HeadlessCheckout.addToCart.',
      security: [{ CartIdHeader: [] }, { BearerAuth: [] }],
      requestBody: {
        required: false,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ShiprocketCheckoutTokenRequest' }
          }
        }
      },
      responses: {
        '200': {
          description: 'Checkout token generated successfully',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  success: { type: 'boolean', example: true },
                  data: {
                    type: 'object',
                    properties: {
                      token: { type: 'string' },
                      expiresAt: { type: 'string', format: 'date-time' },
                      shiprocketOrderId: { type: 'string' },
                      fallbackUrl: { type: 'string' },
                      redirectUrl: { type: 'string' }
                    }
                  }
                }
              }
            }
          }
        },
        '400': { description: 'Empty cart or insufficient stock' },
        '503': { description: 'Shiprocket disabled or missing API credentials' }
      }
    }
  },
  '/api/v1/shiprocket/orders/verify': {
    get: {
      tags: ['Shiprocket Checkout'],
      summary: 'Verify Shiprocket order status after checkout redirect',
      description: 'Treats browser query hints (oid/ost) as untrusted and queries Shiprocket Order Details API / PostgreSQL to return verified order state.',
      parameters: [
        { name: 'oid', in: 'query', required: true, schema: { type: 'string' }, description: 'Shiprocket order_id from redirect query parameter' }
      ],
      responses: {
        '200': { description: 'Verified order status and payload' },
        '400': { description: 'Missing oid query parameter' }
      }
    }
  },
  '/api/v1/admin/shiprocket/sync-product/{id}': {
    post: {
      tags: ['Shiprocket Admin'],
      summary: 'Manually trigger Shiprocket Product Webhook sync',
      security: [{ BearerAuth: [] }],
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
      ],
      responses: {
        '200': { description: 'Sync status result' }
      }
    }
  },
  '/api/v1/admin/shiprocket/sync-collection/{id}': {
    post: {
      tags: ['Shiprocket Admin'],
      summary: 'Manually trigger Shiprocket Collection Webhook sync',
      security: [{ BearerAuth: [] }],
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
      ],
      responses: {
        '200': { description: 'Sync status result' }
      }
    }
  },
  '/api/v1/admin/shiprocket/orders/{orderId}': {
    get: {
      tags: ['Shiprocket Admin'],
      summary: 'Fetch authoritative order details directly from Shiprocket',
      security: [{ BearerAuth: [] }],
      parameters: [
        { name: 'orderId', in: 'path', required: true, schema: { type: 'string' } }
      ],
      responses: {
        '200': { description: 'Shiprocket order details payload' },
        '404': { description: 'Order not found on Shiprocket' }
      }
    }
  },
  '/api/v1/admin/shiprocket/orders/reconcile': {
    post: {
      tags: ['Shiprocket Admin'],
      summary: 'Reconcile orders from Shiprocket Order List API',
      security: [{ BearerAuth: [] }],
      requestBody: {
        required: false,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                startDate: { type: 'string', format: 'date-time' },
                endDate: { type: 'string', format: 'date-time' },
                status: { type: 'string', enum: ['SUCCESS', 'INITIATED'] },
                limit: { type: 'integer', maximum: 250, default: 200 },
                page: { type: 'integer', minimum: 0, default: 0 }
              }
            }
          }
        }
      },
      responses: {
        '200': { description: 'Count of checked and synced orders' }
      }
    }
  },
  '/api/v1/admin/shiprocket/refunds/initiate': {
    post: {
      tags: ['Shiprocket Admin'],
      summary: 'Initiate idempotent refund on Shiprocket Checkout order',
      security: [{ BearerAuth: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ShiprocketRefundRequest' }
          }
        }
      },
      responses: {
        '200': { description: 'Refund initiated or idempotent result returned' },
        '400': { description: 'Invalid amount or missing Shiprocket reference' },
        '404': { description: 'Order not found' }
      }
    }
  },
  '/api/v1/admin/shiprocket/refunds/reports': {
    get: {
      tags: ['Shiprocket Admin'],
      summary: 'Fetch refund reports from Shiprocket',
      security: [{ BearerAuth: [] }],
      parameters: [
        { name: 'from', in: 'query', required: true, schema: { type: 'string', example: '2026-12-01' } },
        { name: 'to', in: 'query', required: true, schema: { type: 'string', example: '2026-12-18' } },
        { name: 'page', in: 'query', schema: { type: 'integer', default: 0 } }
      ],
      responses: {
        '200': { description: 'Shiprocket refund report list' },
        '400': { description: 'Missing from/to dates' }
      }
    }
  },
  '/webhooks/courier-tracking': {
    post: {
      tags: ['Shiprocket Webhooks'],
      summary: 'Courier tracking scan webhook receiver (secured by x-api-key)',
      responses: {
        '200': { description: 'Webhook acknowledged immediately' },
        '401': { description: 'Invalid or missing x-api-key header' }
      }
    }
  }
};

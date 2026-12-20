export const adminOpenApiPaths = {
  '/api/v1/admin/login': {
    post: {
      tags: ['Admin'],
      summary: 'Admin login (returns JWT)',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['username', 'password'],
              properties: {
                username: { type: 'string', example: 'admin' },
                password: { type: 'string', format: 'password' }
              }
            }
          }
        }
      },
      responses: { '200': { description: 'Admin JWT token issued' }, '401': { description: 'Invalid credentials' } }
    }
  },
  '/api/v1/admin/settings': {
    get: { tags: ['Admin'], summary: 'Get platform settings', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Settings object' } } },
    put: {
      tags: ['Admin'],
      summary: 'Update platform settings',
      security: [{ BearerAuth: [] }],
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } },
      responses: { '200': { description: 'Updated settings' } }
    },
    patch: {
      tags: ['Admin'],
      summary: 'Partially update platform settings',
      security: [{ BearerAuth: [] }],
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } },
      responses: { '200': { description: 'Updated settings' } }
    }
  },
  '/api/v1/admin/audit-logs': {
    get: { tags: ['Admin'], summary: 'Get admin audit logs', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Audit logs list' } } }
  },
  '/api/v1/admin/analytics': {
    get: { tags: ['Admin'], summary: 'Get admin analytics dashboard data', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Analytics metrics' } } }
  },
  '/api/v1/analytics/overview': {
    get: { tags: ['Admin'], summary: 'Get analytics overview', responses: { '200': { description: 'Overview metrics' } } }
  },
  '/api/v1/inventory/summary': {
    get: { tags: ['Admin'], summary: 'Get inventory summary & low stock alerts', responses: { '200': { description: 'Inventory summary' } } }
  },
  '/api/v1/admin/products': {
    get: {
      tags: ['Admin Catalog'],
      summary: 'List products for admin management',
      security: [{ BearerAuth: [] }],
      parameters: [
        { name: 'search', in: 'query', schema: { type: 'string' } },
        { name: 'category', in: 'query', schema: { type: 'string' } },
        { name: 'status', in: 'query', schema: { type: 'string' } },
        { name: 'stock', in: 'query', schema: { type: 'string' } },
        { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
        { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } }
      ],
      responses: { '200': { description: 'Paginated admin products' } }
    },
    post: {
      tags: ['Admin Catalog'],
      summary: 'Create product (auto-syncs Shiprocket product webhook)',
      security: [{ BearerAuth: [] }],
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Product' } } } },
      responses: { '201': { description: 'Product created' } }
    }
  },
  '/api/v1/admin/products/{id}': {
    put: {
      tags: ['Admin Catalog'],
      summary: 'Update product (auto-syncs Shiprocket product webhook)',
      security: [{ BearerAuth: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Product' } } } },
      responses: { '200': { description: 'Product updated' } }
    },
    delete: {
      tags: ['Admin Catalog'],
      summary: 'Soft-delete / hide product (auto-syncs Shiprocket webhook)',
      security: [{ BearerAuth: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Product hidden' } }
    }
  },
  '/api/v1/admin/products/{id}/rating': {
    patch: {
      tags: ['Admin Catalog'],
      summary: 'Override product rating (audited)',
      security: [{ BearerAuth: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } },
      responses: { '200': { description: 'Rating updated' } }
    }
  },
  '/api/v1/admin/products/export-csv': {
    get: { tags: ['Admin Catalog'], summary: 'Export products catalog CSV', security: [{ BearerAuth: [] }], responses: { '200': { description: 'CSV file download' } } }
  },
  '/api/v1/admin/products/import-csv': {
    post: {
      tags: ['Admin Catalog'],
      summary: 'Import products from CSV string',
      security: [{ BearerAuth: [] }],
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { csvContent: { type: 'string' } } } } } },
      responses: { '200': { description: 'Import count summary' } }
    }
  },
  '/api/v1/admin/upload': {
    post: {
      tags: ['Admin Catalog'],
      summary: 'Upload base64 image asset into category folder',
      security: [{ BearerAuth: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['data'],
              properties: {
                data: { type: 'string', description: 'Base64 data URL or raw base64' },
                fileName: { type: 'string', example: 'product.jpg' },
                mimeType: { type: 'string', example: 'image/jpeg' },
                prefix: { type: 'string' },
                folder: { type: 'string', enum: ['products', 'banners', 'combos', 'categories'], default: 'products' }
              }
            }
          }
        }
      },
      responses: { '200': { description: 'Uploaded asset URL' } }
    }
  },
  '/api/v1/admin/orders': {
    get: {
      tags: ['Admin Orders & Returns'],
      summary: 'List orders with admin filters',
      security: [{ BearerAuth: [] }],
      parameters: [
        { name: 'search', in: 'query', schema: { type: 'string' } },
        { name: 'status', in: 'query', schema: { type: 'string' } },
        { name: 'payment', in: 'query', schema: { type: 'string' } },
        { name: 'courier', in: 'query', schema: { type: 'string' } },
        { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
        { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } }
      ],
      responses: { '200': { description: 'Paginated orders list' } }
    }
  },
  '/api/v1/admin/orders/{id}/cancel': {
    post: {
      tags: ['Admin Orders & Returns'],
      summary: 'Cancel order from admin (triggers Shiprocket refund if applicable)',
      security: [{ BearerAuth: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['reason'],
              properties: {
                reason: { type: 'string' },
                internalNote: { type: 'string' },
                refundSource: { type: 'boolean', default: true },
                cancelShipment: { type: 'boolean', default: true },
                restock: { type: 'boolean', default: true },
                notify: { type: 'boolean', default: true }
              }
            }
          }
        }
      },
      responses: { '200': { description: 'Order cancelled' } }
    }
  },
  '/api/v1/admin/returns': {
    get: { tags: ['Admin Orders & Returns'], summary: 'List return requests in admin', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Returns list' } } }
  },
  '/api/v1/admin/returns/{id}/approve': {
    post: {
      tags: ['Admin Orders & Returns'],
      summary: 'Approve return request',
      security: [{ BearerAuth: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Return approved' } }
    }
  },
  '/api/v1/admin/returns/{id}/reject': {
    post: {
      tags: ['Admin Orders & Returns'],
      summary: 'Reject return request',
      security: [{ BearerAuth: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: false, content: { 'application/json': { schema: { type: 'object', properties: { reason: { type: 'string' } } } } } },
      responses: { '200': { description: 'Return rejected' } }
    }
  },
  '/api/v1/admin/coupons': {
    get: { tags: ['Admin Marketing'], summary: 'List coupons', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Coupons list' } } },
    post: { tags: ['Admin Marketing'], summary: 'Create coupon', security: [{ BearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CouponCreateBody' } } } }, responses: { '201': { description: 'Coupon created' } } }
  },
  '/api/v1/admin/coupons/{id}': {
    put: { tags: ['Admin Marketing'], summary: 'Update coupon', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CouponCreateBody' } } } }, responses: { '200': { description: 'Coupon updated' } } },
    delete: { tags: ['Admin Marketing'], summary: 'Soft-delete coupon', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Coupon deleted' } } }
  },
  '/api/v1/admin/banners': {
    get: { tags: ['Admin Marketing'], summary: 'List banners', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Banners list' } } },
    post: { tags: ['Admin Marketing'], summary: 'Create banner', security: [{ BearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } }, responses: { '201': { description: 'Banner created' } } }
  },
  '/api/v1/admin/banners/{id}': {
    put: { tags: ['Admin Marketing'], summary: 'Update banner', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } }, responses: { '200': { description: 'Banner updated' } } },
    delete: { tags: ['Admin Marketing'], summary: 'Delete banner', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Banner deleted' } } }
  },
  '/api/v1/admin/notices': {
    get: { tags: ['Admin Marketing'], summary: 'List notices', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Notices list' } } },
    post: { tags: ['Admin Marketing'], summary: 'Create notice', security: [{ BearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } }, responses: { '201': { description: 'Notice created' } } }
  },
  '/api/v1/admin/notices/{id}': {
    put: { tags: ['Admin Marketing'], summary: 'Update notice', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } }, responses: { '200': { description: 'Notice updated' } } },
    delete: { tags: ['Admin Marketing'], summary: 'Delete notice', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Notice deleted' } } }
  },
  '/api/v1/admin/categories': {
    get: { tags: ['Admin Catalog'], summary: 'List categories (including hidden)', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Category list' } } },
    post: { tags: ['Admin Catalog'], summary: 'Create category (auto-syncs Shiprocket collection webhook)', security: [{ BearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Category' } } } }, responses: { '201': { description: 'Category created' } } }
  },
  '/api/v1/admin/categories/{id}': {
    get: { tags: ['Admin Catalog'], summary: 'Get category by ID', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Category detail' } } },
    put: { tags: ['Admin Catalog'], summary: 'Update category (auto-syncs Shiprocket collection webhook)', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Category' } } } }, responses: { '200': { description: 'Category updated' } } },
    delete: { tags: ['Admin Catalog'], summary: 'Delete category (auto-syncs Shiprocket collection webhook)', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Category deleted' } } }
  },
  '/api/v1/admin/combos': {
    get: { tags: ['Admin Catalog'], summary: 'List product combos', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Combos list' } } },
    post: { tags: ['Admin Catalog'], summary: 'Create product combo (auto-syncs parent Shiprocket product)', security: [{ BearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductCombo' } } } }, responses: { '201': { description: 'Combo created' } } }
  },
  '/api/v1/admin/combos/{id}': {
    get: { tags: ['Admin Catalog'], summary: 'Get combo by ID', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Combo detail' } } },
    put: { tags: ['Admin Catalog'], summary: 'Update combo (auto-syncs parent Shiprocket product)', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductCombo' } } } }, responses: { '200': { description: 'Combo updated' } } },
    delete: { tags: ['Admin Catalog'], summary: 'Delete combo (auto-syncs parent Shiprocket product)', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Combo deleted' } } }
  },
  '/api/v1/admin/brands': {
    get: { tags: ['Admin Catalog'], summary: 'List brands', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Brands list' } } },
    post: { tags: ['Admin Catalog'], summary: 'Create brand with R2 logo', security: [{ BearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } }, responses: { '201': { description: 'Brand created' } } }
  },
  '/api/v1/admin/brands/{id}': {
    get: { tags: ['Admin Catalog'], summary: 'Get brand by ID', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Brand detail' } } },
    put: { tags: ['Admin Catalog'], summary: 'Update brand', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } }, responses: { '200': { description: 'Brand updated' } } },
    delete: { tags: ['Admin Catalog'], summary: 'Delete brand', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Brand deleted' } } }
  },
  '/api/v1/admin/media/presign': {
    post: {
      tags: ['Admin Media (R2)'],
      summary: 'Generate short-lived presigned PUT URLs for browser-to-R2 image upload',
      security: [{ BearerAuth: [] }],
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } },
      responses: { '200': { description: 'Presigned URLs and required headers' }, '401': { description: 'Unauthorized' }, '403': { description: 'Forbidden' } }
    }
  },
  '/api/v1/admin/media/verify': {
    post: {
      tags: ['Admin Media (R2)'],
      summary: 'Verify uploaded R2 objects via HeadObject and magic-byte/image inspection',
      security: [{ BearerAuth: [] }],
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } },
      responses: { '200': { description: 'Verified media assets' } }
    }
  },
  '/api/v1/admin/media/register': {
    post: {
      tags: ['Admin Media (R2)'],
      summary: 'Register verified media assets onto product/combo/category/banner/brand',
      security: [{ BearerAuth: [] }],
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } },
      responses: { '200': { description: 'Media registered' } }
    }
  },
  '/api/v1/admin/media/resource/{resourceType}/{resourceId}': {
    get: {
      tags: ['Admin Media (R2)'],
      summary: 'List verified media assets and responsive variants for a resource',
      security: [{ BearerAuth: [] }],
      parameters: [
        { name: 'resourceType', in: 'path', required: true, schema: { type: 'string', enum: ['PRODUCT', 'COMBO', 'CATEGORY', 'BANNER', 'BRAND'] } },
        { name: 'resourceId', in: 'path', required: true, schema: { type: 'string' } }
      ],
      responses: { '200': { description: 'Resource media groups and assets' } }
    }
  },
  '/api/v1/admin/media/{resourceType}/{resourceId}/reorder': {
    put: {
      tags: ['Admin Media (R2)'],
      summary: 'Reorder images and set primary image',
      security: [{ BearerAuth: [] }],
      parameters: [
        { name: 'resourceType', in: 'path', required: true, schema: { type: 'string' } },
        { name: 'resourceId', in: 'path', required: true, schema: { type: 'string' } }
      ],
      responses: { '200': { description: 'Order updated' } }
    }
  },
  '/api/v1/admin/media/{assetId}': {
    delete: {
      tags: ['Admin Media (R2)'],
      summary: 'Delete media asset safely (checks shared references before removing from R2)',
      security: [{ BearerAuth: [] }],
      parameters: [{ name: 'assetId', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'Media deleted' } }
    }
  },
  '/api/v1/admin/media/cleanup-orphans': {
    post: {
      tags: ['Admin Media (R2)'],
      summary: 'Clean up abandoned PENDING and orphaned R2 objects',
      security: [{ BearerAuth: [] }],
      responses: { '200': { description: 'Cleanup summary' } }
    }
  }
};

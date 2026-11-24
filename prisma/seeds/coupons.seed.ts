export const couponsSeed = [
  {
    code: 'WELCOME50',
    type: 'FLAT',
    value: 50,
    minOrder: 499,
    scope: 'all',
    usageLimit: 5000,
    perUserLimit: 1,
    isActive: true
  },
  {
    code: 'HEALTH15',
    type: 'PERCENTAGE',
    value: 15,
    maxDiscount: 150,
    minOrder: 799,
    scope: 'all',
    usageLimit: 2000,
    perUserLimit: 2,
    isActive: true
  },
  {
    code: 'FREESHIP',
    type: 'FREE_DELIVERY',
    value: 40,
    minOrder: 399,
    scope: 'all',
    usageLimit: 10000,
    perUserLimit: 3,
    isActive: true
  }
];

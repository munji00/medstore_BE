export const RedisKeys = {
  product: (idOrSlug: string) => `catalog:product:${idOrSlug}`,
  productList: (params: string) => `catalog:products:list:${params}`,
  categories: () => 'catalog:categories:all',
  cart: (cartId: string) => `cart:${cartId}`,
  otp: (mobile: string) => `auth:otp:${mobile}`,
  pincodeDelivery: (pincode: string) => `shipping:pincode:${pincode}`,
  orderTracking: (orderNumber: string) => `order:track:${orderNumber}`
};

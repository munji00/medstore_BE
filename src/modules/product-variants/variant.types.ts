export interface ProductVariant {
  id: string;
  productId: string;
  title: string;
  sku: string;
  price: number;
  mrp: number;
  stock: number;
  attributes: Record<string, string>;
}

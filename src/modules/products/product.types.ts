export interface QueryProductsDto {
  category?: string;
  dosageForm?: string;
  availability?: string;
  minPrice?: string;
  maxPrice?: string;
  search?: string;
  sort?: string;
  page?: string;
  limit?: string;
}

export interface CreateProductDto {
  name: string;
  sku: string;
  category: string;
  dosageForm: string;
  price: number;
  mrp: number;
  stock: number;
  shortBenefit?: string;
  description?: string;
  directions?: string;
  composition?: string;
  primaryImage: string;
  secondaryImage: string;
}

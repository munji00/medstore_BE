export interface ProductComboDto {
  id?: string;
  productId: string;
  name: string;
  quantity: number;
  price: number;
  mrp?: number;
  image?: string | null;
  badge?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}

export interface ComboFilter {
  productId?: string;
  isActive?: boolean;
  search?: string;
}

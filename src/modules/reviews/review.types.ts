export interface ReviewDto {
  id: string;
  productId: string;
  userName: string;
  rating: number;
  text: string;
  isVerified: boolean;
  isDummy?: boolean;
  label?: string;
  isHidden?: boolean;
  createdAt: string;
}

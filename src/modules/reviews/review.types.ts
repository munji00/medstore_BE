export interface ReviewDto {
  id: string;
  productId: string;
  userName: string;
  rating: number;
  title?: string | null;
  text: string;
  images?: string[];
  isVerified: boolean;
  isDummy?: boolean;
  label?: string;
  isHidden?: boolean;
  createdAt: string;
}

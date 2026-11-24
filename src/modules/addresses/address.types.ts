export interface AddressDto {
  id?: string;
  userId: string;
  fullName: string;
  tag: 'Home' | 'Work' | 'Other';
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
  isDefault?: boolean;
}

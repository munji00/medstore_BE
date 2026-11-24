export interface RequestOtpDto {
  mobile: string;
}

export interface VerifyOtpDto {
  mobile: string;
  otp: string;
  guestCartId?: string;
}

export interface AuthSession {
  user: {
    id: string;
    mobile: string;
    name?: string;
    role: string;
  };
  token: string;
}

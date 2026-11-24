export interface OtpRequestDto {
  mobile: string;
}

export interface OtpVerifyDto {
  mobile: string;
  otp: string;
}

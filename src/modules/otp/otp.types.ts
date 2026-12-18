export interface OtpRequestDto {
  mobile: string;
}

export interface OtpVerifyDto {
  mobile: string;
  otp: string;
}

export interface OtpResendDto {
  mobile: string;
}

export interface OtpResponseDto {
  success: boolean;
  mobile: string;
  expiresInSeconds: number;
  cooldownSeconds: number;
  message: string;
  devOtp?: string;
}

export interface OtpVerifyResponseDto {
  success: boolean;
  verified: boolean;
  message: string;
}

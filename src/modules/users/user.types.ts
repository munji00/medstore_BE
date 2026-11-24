export interface UserDto {
  id: string;
  mobile: string;
  name?: string;
  email?: string;
  role: string;
}

export interface UpdateUserProfileDto {
  name?: string;
  email?: string;
}

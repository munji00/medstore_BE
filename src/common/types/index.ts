export interface RequestUser {
  id: string;
  mobile: string;
  name?: string;
  email?: string;
  role?: 'USER' | 'ADMIN';
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

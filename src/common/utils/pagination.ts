export interface PaginationOptions {
  page?: string | number;
  limit?: string | number;
}

export function parsePagination(options: PaginationOptions, defaultLimit: number = 8) {
  const page = Math.max(1, parseInt(String(options.page || 1), 10));
  const limit = Math.max(1, Math.min(100, parseInt(String(options.limit || defaultLimit), 10)));
  const skip = (page - 1) * limit;

  return { page, limit, skip };
}

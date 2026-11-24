import { store } from '../../db/store.js';
import { ReturnRequestDto } from './refund.types.js';

export class RefundRepository {
  async findAll(): Promise<ReturnRequestDto[]> {
    return store.returnRequests as any;
  }

  async findById(id: string): Promise<ReturnRequestDto | null> {
    return (store.returnRequests.find(r => r.id === id) as any) || null;
  }

  async create(data: ReturnRequestDto): Promise<ReturnRequestDto> {
    store.returnRequests.unshift(data as any);
    return data;
  }

  async update(id: string, data: Partial<ReturnRequestDto>): Promise<ReturnRequestDto | null> {
    const existing = store.returnRequests.find(r => r.id === id);
    if (!existing) return null;
    Object.assign(existing, data);
    return existing as any;
  }
}

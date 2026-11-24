import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { AddressDto } from './address.types.js';

export class AddressRepository {
  async findByUserId(userId: string): Promise<AddressDto[]> {
    try {
      const items = await prisma.address.findMany({ where: { userId } });
      if (items && items.length) return items as any;
    } catch (e) {}

    return store.addresses.filter(a => a.userId === userId);
  }

  async findById(id: string): Promise<AddressDto | null> {
    try {
      const item = await prisma.address.findUnique({ where: { id } });
      if (item) return item as any;
    } catch (e) {}

    return store.addresses.find(a => a.id === id) || null;
  }

  async create(data: AddressDto): Promise<AddressDto> {
    const newAddress: AddressDto = {
      ...data,
      id: `addr_${Date.now()}`
    };

    if (newAddress.isDefault) {
      store.addresses.forEach(a => {
        if (a.userId === data.userId) a.isDefault = false;
      });
    }

    try {
      if (newAddress.isDefault) {
        await prisma.address.updateMany({
          where: { userId: data.userId },
          data: { isDefault: false }
        });
      }
      const created = await prisma.address.create({
        data: {
          id: newAddress.id,
          userId: data.userId,
          fullName: data.fullName,
          tag: data.tag,
          phone: data.phone,
          addressLine: data.addressLine,
          city: data.city,
          state: data.state,
          pincode: data.pincode,
          isDefault: !!data.isDefault
        }
      });
      if (created) return created as any;
    } catch (e) {}

    store.addresses.push(newAddress as any);
    return newAddress;
  }

  async update(id: string, data: Partial<AddressDto>): Promise<AddressDto | null> {
    const existing = store.addresses.find(a => a.id === id);
    if (!existing) return null;

    Object.assign(existing, data);
    return existing;
  }

  async delete(id: string): Promise<boolean> {
    const index = store.addresses.findIndex(a => a.id === id);
    if (index === -1) return false;
    store.addresses.splice(index, 1);
    return true;
  }
}

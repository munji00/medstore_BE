import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { AddressDto } from './address.types.js';
import { AddressScope } from './address.service.js';

function normalizeIndianPhone(rawPhone?: string | null): string {
  const digits = String(rawPhone || '').replace(/\D/g, '').slice(-10);
  return digits.length === 10 ? `+91 ${digits}` : '+91 0000000000';
}

export class AddressRepository {
  async findByScope(scope: AddressScope): Promise<AddressDto[]> {
    const userId = scope.userId;
    const orderNumbers = Array.isArray(scope.orderNumbers) ? scope.orderNumbers.filter(Boolean) : [];
    const addressIds = Array.isArray(scope.addressIds) ? scope.addressIds.filter(Boolean) : [];

    if (!userId && orderNumbers.length === 0 && addressIds.length === 0) {
      return [];
    }

    try {
      const matchedOrders = orderNumbers.length > 0
        ? await prisma.order.findMany({
            where: {
              OR: [
                { orderNumber: { in: orderNumbers } },
                { shiprocketOrderId: { in: orderNumbers } }
              ]
            },
            orderBy: { placedAt: 'desc' },
            select: { userId: true, addressSnapshot: true, placedAt: true }
          })
        : [];

      const scopedUserIds = Array.from(
        new Set([
          ...(userId ? [userId] : []),
          ...matchedOrders.map((o) => o.userId).filter(Boolean)
        ])
      );

      const orClauses: any[] = [];
      if (scopedUserIds.length > 0) orClauses.push({ userId: { in: scopedUserIds } });
      if (addressIds.length > 0) orClauses.push({ id: { in: addressIds } });

      const dbAddresses: any[] = orClauses.length > 0
        ? await prisma.address.findMany({
            where: { OR: orClauses },
            orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }]
          })
        : [];

      // Merge unique delivery addresses from matching orders if not yet saved as Address rows
      const seen = new Set(
        dbAddresses.map((a) => `${String(a.addressLine || '').trim().toLowerCase()}|${String(a.pincode || '').trim()}`)
      );
      const merged: any[] = [...dbAddresses];

      for (const ord of matchedOrders) {
        const snap: any = ord.addressSnapshot;
        if (!snap || typeof snap !== 'object') continue;
        const line = String(snap.addressLine || '').trim();
        const pin = String(snap.pincode || '').trim();
        if (!line || !pin || line === 'Address provided at Shiprocket checkout') continue;
        const sig = `${line.toLowerCase()}|${pin}`;
        if (seen.has(sig)) continue;
        seen.add(sig);
        merged.push({
          id: `order_addr_${Buffer.from(sig).toString('hex').slice(0, 12)}`,
          userId: ord.userId,
          fullName: snap.fullName || 'Customer',
          tag: snap.tag || 'Home',
          phone: snap.phone || '',
          addressLine: line,
          city: snap.city || '',
          state: snap.state || '',
          pincode: pin,
          isDefault: merged.length === 0
        });
      }

      return merged;
    } catch {}

    const orderNumSet = new Set(orderNumbers);
    const addrIdSet = new Set(addressIds);
    return store.addresses.filter(
      (a) =>
        (userId && a.userId === userId) ||
        Boolean(a.id && addrIdSet.has(a.id)) ||
        store.orders.some((o: any) => orderNumSet.has(o.orderNumber) && o.userId === a.userId)
    );
  }

  async canAccessAddress(address: AddressDto, scope: AddressScope): Promise<boolean> {
    if (scope.userId && address.userId === scope.userId) return true;
    if (address.id && scope.addressIds?.includes(address.id)) return true;
    if (scope.orderNumbers && scope.orderNumbers.length > 0) {
      try {
        const matchingOrder = await prisma.order.findFirst({
          where: {
            userId: address.userId,
            OR: [
              { orderNumber: { in: scope.orderNumbers } },
              { shiprocketOrderId: { in: scope.orderNumbers } }
            ]
          },
          select: { id: true }
        });
        if (matchingOrder) return true;
      } catch {}
    }
    return false;
  }

  async findByUserId(userId: string): Promise<AddressDto[]> {
    return this.findByScope({ userId });
  }

  async findById(id: string): Promise<AddressDto | null> {
    try {
      const item = await prisma.address.findUnique({ where: { id } });
      if (item) return item as any;
    } catch {}

    return store.addresses.find(a => a.id === id) || null;
  }

  async create(data: AddressDto): Promise<AddressDto> {
    let resolvedUserId = data.userId;

    try {
      if (resolvedUserId) {
        const userExists = await prisma.user.findUnique({ where: { id: resolvedUserId } });
        if (!userExists) resolvedUserId = '';
      }

      if (!resolvedUserId) {
        const mobile = normalizeIndianPhone(data.phone);
        let user = await prisma.user.findUnique({ where: { mobile } });
        if (!user) {
          user = await prisma.user.create({
            data: {
              mobile,
              name: data.fullName || 'Customer',
              role: 'CUSTOMER'
            }
          });
        }
        resolvedUserId = user.id;
      }

      const newId = `addr_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
      if (data.isDefault) {
        await prisma.address.updateMany({
          where: { userId: resolvedUserId },
          data: { isDefault: false }
        });
      }
      const created = await prisma.address.create({
        data: {
          id: newId,
          userId: resolvedUserId,
          fullName: data.fullName,
          tag: data.tag || 'Home',
          phone: data.phone,
          addressLine: data.addressLine,
          city: data.city,
          state: data.state,
          pincode: data.pincode,
          isDefault: !!data.isDefault
        }
      });
      if (created) return created as any;
    } catch {}

    const fallbackId = `addr_${Date.now()}`;
    const newAddress: AddressDto = {
      ...data,
      userId: resolvedUserId || data.userId || 'guest',
      id: fallbackId
    };
    if (newAddress.isDefault) {
      store.addresses.forEach(a => {
        if (a.userId === newAddress.userId) a.isDefault = false;
      });
    }
    store.addresses.push(newAddress as any);
    return newAddress;
  }

  async update(id: string, data: Partial<AddressDto>): Promise<AddressDto | null> {
    try {
      const updated = await prisma.address.update({
        where: { id },
        data: {
          ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
          ...(data.tag !== undefined ? { tag: data.tag } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.addressLine !== undefined ? { addressLine: data.addressLine } : {}),
          ...(data.city !== undefined ? { city: data.city } : {}),
          ...(data.state !== undefined ? { state: data.state } : {}),
          ...(data.pincode !== undefined ? { pincode: data.pincode } : {}),
          ...(data.isDefault !== undefined ? { isDefault: !!data.isDefault } : {})
        }
      });
      if (updated) return updated as any;
    } catch {}

    const existing = store.addresses.find(a => a.id === id);
    if (!existing) return null;

    Object.assign(existing, data);
    return existing;
  }

  async delete(id: string): Promise<boolean> {
    try {
      await prisma.address.delete({ where: { id } });
      return true;
    } catch {}

    const index = store.addresses.findIndex(a => a.id === id);
    if (index === -1) return false;
    store.addresses.splice(index, 1);
    return true;
  }
}

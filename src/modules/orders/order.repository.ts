import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { OrderDto } from './order.types.js';

export class OrderRepository {
  async findAll(filter?: any): Promise<OrderDto[]> {
    try {
      const items = await prisma.order.findMany({
        include: { items: true, address: true, returnRequest: true }
      });
      if (items && items.length) return items as any;
    } catch (e) {}

    let list = [...store.orders];
    if (filter?.status) {
      list = list.filter(o => o.status === filter.status);
    }
    if (filter?.userId) {
      list = list.filter(o => o.userId === filter.userId);
    }
    return list as any;
  }

  async findByIdOrNumber(idOrNumber: string): Promise<OrderDto | null> {
    try {
      const item = await prisma.order.findFirst({
        where: { OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }] },
        include: { items: true, address: true, returnRequest: true }
      });
      if (item) return item as any;
    } catch (e) {}

    return (store.orders.find(o => o.id === idOrNumber || o.orderNumber === idOrNumber) as any) || null;
  }

  async create(order: OrderDto): Promise<OrderDto> {
    store.orders.unshift(order as any);
    return order;
  }

  async update(id: string, data: Partial<OrderDto>): Promise<OrderDto | null> {
    const order = store.orders.find(o => o.id === id);
    if (!order) return null;
    Object.assign(order, data);
    return order as any;
  }
}

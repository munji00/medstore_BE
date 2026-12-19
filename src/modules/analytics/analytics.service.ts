import { prisma } from '../../infrastructure/database/prisma.js';
import { AnalyticsOverview } from './analytics.types.js';

export class AnalyticsService {
  async getOverview(): Promise<AnalyticsOverview> {
    let orders: any[] = [];
    let activeUsers = 0;
    let categories: any[] = [];

    try {
      [orders, activeUsers, categories] = await Promise.all([
        prisma.order.findMany({ select: { total: true, exactTotal: true, status: true } }),
        prisma.user.count({ where: { role: 'CUSTOMER' } }),
        prisma.category.findMany({ include: { _count: { select: { products: true } } } })
      ]);
    } catch {
      orders = [];
    }

    const totalOrders = orders.length;
    const totalRevenue = orders.reduce((sum, o) => sum + Number(o.exactTotal ?? o.total ?? 0), 0);
    const avgOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;
    const totalProducts = categories.reduce((sum, c) => sum + (c._count?.products || 0), 0);

    const categoryBreakdown = categories.map(c => {
      const count = c._count?.products || 0;
      return {
        category: c.name,
        count,
        percentage: totalProducts > 0 ? Math.round((count / totalProducts) * 100) : 0
      };
    });

    const statusCounts: Record<string, number> = {};
    for (const o of orders) {
      statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
    }

    const statusBreakdown = Object.entries(statusCounts).map(([status, count]) => ({
      status,
      count
    }));

    return {
      totalRevenue,
      totalOrders,
      avgOrderValue,
      activeUsers,
      revenueByDay: [],
      categoryBreakdown,
      statusBreakdown
    };
  }
}

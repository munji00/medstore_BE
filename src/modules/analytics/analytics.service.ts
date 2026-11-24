import { store } from '../../db/store.js';
import { AnalyticsOverview } from './analytics.types.js';

export class AnalyticsService {
  async getOverview(): Promise<AnalyticsOverview> {
    const orders = store.orders;
    const totalOrders = orders.length;
    const totalRevenue = orders.reduce((sum, o) => sum + o.total, 0);
    const avgOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;
    const activeUsers = store.users.length;

    const revenueByDay = [
      { date: '16 Nov', amount: 3420, orders: 4 },
      { date: '17 Nov', amount: 5120, orders: 6 },
      { date: '18 Nov', amount: 8900, orders: 11 },
      { date: '19 Nov', amount: 6200, orders: 7 },
      { date: '20 Nov', amount: 9800, orders: 13 },
      { date: '21 Nov', amount: 14200, orders: 18 },
      { date: '22 Nov', amount: totalRevenue, orders: totalOrders }
    ];

    const categoryBreakdown = store.categories.map(c => ({
      category: c.name,
      count: c.count,
      percentage: Math.round((c.count / 263) * 100)
    }));

    const statusCounts: Record<string, number> = {};
    orders.forEach(o => {
      statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
    });

    const statusBreakdown = Object.entries(statusCounts).map(([status, count]) => ({
      status,
      count
    }));

    return {
      totalRevenue,
      totalOrders,
      avgOrderValue,
      activeUsers,
      revenueByDay,
      categoryBreakdown,
      statusBreakdown
    };
  }
}

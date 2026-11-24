export interface AnalyticsOverview {
  totalRevenue: number;
  totalOrders: number;
  avgOrderValue: number;
  activeUsers: number;
  revenueByDay: { date: string; amount: number; orders: number }[];
  categoryBreakdown: { category: string; count: number; percentage: number }[];
  statusBreakdown: { status: string; count: number }[];
}

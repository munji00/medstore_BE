import { Router, Request, Response } from 'express';
import { store } from '../db/store.js';
import { ReturnRequest } from '../db/types.js';

const router = Router();

function getUserId(req: Request): string {
  const customId = req.headers['x-user-id'] as string;
  return customId || 'usr_1';
}

// GET /api/v1/returns
router.get('/', (req: Request, res: Response) => {
  const userId = getUserId(req);
  const returns = store.returnRequests.filter(r => r.userId === userId);
  res.json({ success: true, data: returns });
});

// POST /api/v1/returns
router.post('/', (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { orderId, items, reason } = req.body;

  if (!orderId || !items || !items.length || !reason) {
    return res.status(400).json({ success: false, message: 'Order ID, items, and return reason are required.' });
  }

  const order = store.orders.find(o => o.id === orderId || o.orderNumber === orderId);
  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found.' });
  }

  if (order.status !== 'Delivered') {
    return res.status(400).json({ success: false, message: 'Returns can only be requested for delivered orders.' });
  }

  const refundAmount = items.reduce((sum: number, it: any) => sum + (it.price * it.quantity), 0);

  const newReturn: ReturnRequest = {
    id: `ret_${Date.now()}`,
    orderId: order.id,
    orderNumber: order.orderNumber,
    userId,
    customerName: order.customerName,
    items,
    reason,
    status: 'Requested',
    refundAmount,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  store.returnRequests.unshift(newReturn);

  // Audit log
  store.auditLogs.unshift({
    id: `log_${Date.now()}`,
    adminName: 'Customer App',
    action: 'RETURN_REQUESTED',
    entity: 'ReturnRequest',
    entityId: newReturn.id,
    details: `Return requested for order ${order.orderNumber}. Reason: ${reason}. Amount: Rs. ${refundAmount}`,
    ip: '127.0.0.1',
    timestamp: new Date().toISOString()
  });

  res.status(201).json({
    success: true,
    message: 'Return request submitted successfully. A courier pickup will be arranged upon approval.',
    data: newReturn
  });
});

export default router;

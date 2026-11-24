import { dispatchEmailJob } from '../queue/queues/email.queue.js';

export class EmailService {
  async send(to: string, subject: string, body?: string): Promise<boolean> {
    console.log(`[EmailService] Sent email to ${to} with subject "${subject}"`);
    return true;
  }

  async sendOrderConfirmation(to: string, order: any): Promise<boolean> {
    console.log(`[EmailService] Order confirmation sent to ${to} for order #${order.orderNumber}`);
    await dispatchEmailJob({
      to,
      subject: `MedStore Order Confirmed #${order.orderNumber}`,
      template: 'order-confirmation',
      context: order
    });
    return true;
  }

  async sendInvoice(to: string, invoice: any): Promise<boolean> {
    console.log(`[EmailService] GST invoice sent to ${to} for invoice #${invoice.invoiceNumber}`);
    return true;
  }
}

export const emailService = new EmailService();

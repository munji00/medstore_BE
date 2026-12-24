import { Request, Response } from 'express';
import { AddressService } from './address.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

function parseCsvParam(val: unknown, max = 50): string[] {
  if (typeof val !== 'string') return [];
  return val
    .split(',')
    .map((s) => s.trim().replace(/^#/, ''))
    .filter(Boolean)
    .slice(0, max);
}

export class AddressController {
  private service = new AddressService();

  getAll = async (req: Request, res: Response) => {
    const userId = (req as any).user?.id as string | undefined;
    const orderNumbers = parseCsvParam(req.query.orderNumbers);
    const addressIds = parseCsvParam(req.query.addressIds);
    const addresses = await this.service.getAddresses({ userId, orderNumbers, addressIds });
    return ApiResponse.success(res, addresses);
  };

  create = async (req: Request, res: Response) => {
    const userId = (req as any).user?.id as string | undefined;
    const address = await this.service.createAddress(userId, req.body);
    return ApiResponse.created(res, address, 'Address added successfully');
  };

  update = async (req: Request, res: Response) => {
    const userId = (req as any).user?.id as string | undefined;
    const orderNumbers = parseCsvParam(req.query.orderNumbers);
    const addressIds = parseCsvParam(req.query.addressIds);
    const id = String(req.params.id);
    const address = await this.service.updateAddress({ userId, orderNumbers, addressIds }, id, req.body);
    return ApiResponse.success(res, address, 'Address updated successfully');
  };

  delete = async (req: Request, res: Response) => {
    const userId = (req as any).user?.id as string | undefined;
    const orderNumbers = parseCsvParam(req.query.orderNumbers);
    const addressIds = parseCsvParam(req.query.addressIds);
    const id = String(req.params.id);
    await this.service.deleteAddress({ userId, orderNumbers, addressIds }, id);
    return ApiResponse.success(res, null, 'Address deleted successfully');
  };
}

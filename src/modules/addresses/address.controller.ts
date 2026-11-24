import { Request, Response } from 'express';
import { AddressService } from './address.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class AddressController {
  private service = new AddressService();

  private getUserId(req: Request): string {
    return (req as any).user?.id || 'usr_1';
  }

  getAll = async (req: Request, res: Response) => {
    const userId = this.getUserId(req);
    const addresses = await this.service.getAddresses(userId);
    return ApiResponse.success(res, addresses);
  };

  create = async (req: Request, res: Response) => {
    const userId = this.getUserId(req);
    const address = await this.service.createAddress(userId, req.body);
    return ApiResponse.created(res, address, 'Address added successfully');
  };

  update = async (req: Request, res: Response) => {
    const userId = this.getUserId(req);
    const id = String(req.params.id);
    const address = await this.service.updateAddress(userId, id, req.body);
    return ApiResponse.success(res, address, 'Address updated successfully');
  };

  delete = async (req: Request, res: Response) => {
    const userId = this.getUserId(req);
    const id = String(req.params.id);
    await this.service.deleteAddress(userId, id);
    return ApiResponse.success(res, null, 'Address deleted successfully');
  };
}

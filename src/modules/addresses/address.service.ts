import { AddressRepository } from './address.repository.js';
import { AddressDto } from './address.types.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';

export interface AddressScope {
  userId?: string;
  orderNumbers?: string[];
  addressIds?: string[];
}

export class AddressService {
  private repo = new AddressRepository();

  async getAddresses(scope: AddressScope) {
    return this.repo.findByScope(scope);
  }

  async createAddress(userId: string | undefined, dto: Omit<AddressDto, 'userId'>) {
    return this.repo.create({ ...dto, userId: userId || '' });
  }

  async updateAddress(scope: AddressScope, id: string, dto: Partial<AddressDto>) {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Address not found');
    }
    const allowed = await this.repo.canAccessAddress(existing, scope);
    if (!allowed) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Address not found');
    }
    return this.repo.update(id, dto);
  }

  async deleteAddress(scope: AddressScope, id: string) {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Address not found');
    }
    const allowed = await this.repo.canAccessAddress(existing, scope);
    if (!allowed) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Address not found');
    }
    return this.repo.delete(id);
  }
}

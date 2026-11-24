import { AddressRepository } from './address.repository.js';
import { AddressDto } from './address.types.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';

export class AddressService {
  private repo = new AddressRepository();

  async getAddresses(userId: string) {
    return this.repo.findByUserId(userId);
  }

  async createAddress(userId: string, dto: Omit<AddressDto, 'userId'>) {
    return this.repo.create({ ...dto, userId });
  }

  async updateAddress(userId: string, id: string, dto: Partial<AddressDto>) {
    const existing = await this.repo.findById(id);
    if (!existing || existing.userId !== userId) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Address not found');
    }
    return this.repo.update(id, dto);
  }

  async deleteAddress(userId: string, id: string) {
    const existing = await this.repo.findById(id);
    if (!existing || existing.userId !== userId) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Address not found');
    }
    return this.repo.delete(id);
  }
}

import { VariantRepository } from './variant.repository.js';

export class VariantService {
  private repo = new VariantRepository();

  async getVariantsByProduct(productId: string) {
    return this.repo.findByProductId(productId);
  }
}

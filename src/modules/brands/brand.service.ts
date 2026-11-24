import { BrandRepository } from './brand.repository.js';

export class BrandService {
  private repo = new BrandRepository();

  async getBrands() {
    return this.repo.findAll();
  }
}

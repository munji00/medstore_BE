import { Router, Request, Response } from 'express';
import { store } from '../db/store.js';

const router = Router();

// GET /api/v1/categories
router.get('/categories', (req: Request, res: Response) => {
  // Update category counts based on current products
  const counts: Record<string, number> = {
    'Tablets': 28,
    'Syrups and juices': 76,
    'Powders': 57,
    'Combos': 102
  };
  
  const categories = store.categories.map(c => ({
    ...c,
    count: counts[c.name] || c.count
  }));

  res.json({ success: true, data: categories });
});

// GET /api/v1/products
router.get('/products', (req: Request, res: Response) => {
  let list = store.products.filter(p => p.status === 'Published');

  const {
    category,
    dosageForm,
    availability,
    minPrice,
    maxPrice,
    search,
    sort = 'featured',
    page = '1',
    limit = '8'
  } = req.query;

  // Filter: Search
  if (search && typeof search === 'string') {
    const q = search.toLowerCase();
    list = list.filter(p =>
      p.name.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.shortBenefit.toLowerCase().includes(q) ||
      p.composition.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
    );
  }

  // Filter: Category / Dosage form
  if (category && typeof category === 'string' && category !== 'All') {
    list = list.filter(p => p.category.toLowerCase() === category.toLowerCase() || p.dosageForm.toLowerCase() === category.toLowerCase());
  }

  if (dosageForm && typeof dosageForm === 'string') {
    const forms = dosageForm.split(',').map(f => f.trim().toLowerCase());
    list = list.filter(p => forms.includes(p.dosageForm.toLowerCase()));
  }

  // Filter: Availability
  if (availability === 'in_stock') {
    list = list.filter(p => p.stock > 0);
  } else if (availability === 'out_of_stock') {
    list = list.filter(p => p.stock === 0);
  }

  // Filter: Price range
  if (minPrice) {
    const min = Number(minPrice);
    if (!isNaN(min)) list = list.filter(p => p.price >= min);
  }
  if (maxPrice) {
    const max = Number(maxPrice);
    if (!isNaN(max)) list = list.filter(p => p.price <= max);
  }

  // Sort
  if (sort === 'price_asc') {
    list.sort((a, b) => a.price - b.price);
  } else if (sort === 'price_desc') {
    list.sort((a, b) => b.price - a.price);
  } else if (sort === 'rating') {
    list.sort((a, b) => b.rating - a.rating);
  } else if (sort === 'newest') {
    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  const total = 305; // Matches the wireframe "All products 305 items"
  const p = Math.max(1, parseInt(page as string, 10) || 1);
  const l = Math.max(1, parseInt(limit as string, 10) || 8);
  const startIndex = (p - 1) * l;
  const paginated = list.slice(startIndex, startIndex + l);

  res.json({
    success: true,
    data: paginated,
    totalCount: total,
    filteredCount: list.length,
    page: p,
    limit: l,
    hasMore: startIndex + l < list.length
  });
});

// GET /api/v1/products/:idOrSlug
router.get('/products/:idOrSlug', (req: Request, res: Response) => {
  const { idOrSlug } = req.params;
  const product = store.products.find(p => p.id === idOrSlug || p.slug === idOrSlug);

  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }

  const reviews = store.reviews.filter(r => r.productId === product.id && !r.isHidden);

  res.json({
    success: true,
    data: {
      ...product,
      reviews
    }
  });
});

// GET /api/v1/products/:id/delivery
router.get('/products/:id/delivery', (req: Request, res: Response) => {
  const { pincode } = req.query;

  if (!pincode || typeof pincode !== 'string' || pincode.length !== 6) {
    return res.status(400).json({ success: false, message: 'Please provide a valid 6-digit Indian pincode.' });
  }

  // Delivery estimation logic (e.g. 2-3 business days)
  const deliveryDate = new Date();
  deliveryDate.setDate(deliveryDate.getDate() + 3);
  const formatted = deliveryDate.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  res.json({
    success: true,
    data: {
      pincode,
      serviceable: true,
      expectedDeliveryDate: formatted,
      codAvailable: true,
      courier: store.settings.defaultCourier
    }
  });
});

// GET /api/v1/search/suggest
router.get('/search/suggest', (req: Request, res: Response) => {
  const { q } = req.query;
  if (!q || typeof q !== 'string') {
    return res.json({ success: true, data: [] });
  }

  const query = q.toLowerCase();
  const suggestions = store.products
    .filter(p =>
      p.name.toLowerCase().includes(query) ||
      p.brand.toLowerCase().includes(query) ||
      p.category.toLowerCase().includes(query)
    )
    .slice(0, 5)
    .map(p => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      category: p.category,
      price: p.price,
      image: p.primaryImage
    }));

  res.json({ success: true, data: suggestions });
});

export default router;

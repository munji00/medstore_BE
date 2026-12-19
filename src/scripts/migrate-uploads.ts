import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function run() {
  console.log('🚀 Starting Category-wise Uploads Migration...');

  // 1. Resolve base uploads directory
  const rootUploads = path.resolve(process.cwd(), 'client/public/uploads');
  const parentUploads = path.resolve(process.cwd(), '../client/public/uploads');
  const uploadsDir = fs.existsSync(rootUploads) ? rootUploads : parentUploads;

  console.log(`📁 Resolved Uploads directory: ${uploadsDir}`);

  if (!fs.existsSync(uploadsDir)) {
    console.log('⚠️ Uploads directory does not exist, creating...');
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  // 2. Ensure subdirectories exist
  const subdirs = ['products', 'banners', 'combos', 'categories'];
  for (const sub of subdirs) {
    const subPath = path.join(uploadsDir, sub);
    if (!fs.existsSync(subPath)) {
      fs.mkdirSync(subPath, { recursive: true });
      console.log(`✓ Created subdirectory: /uploads/${sub}/`);
    }
  }

  // 3. Move existing files from root uploads into category subdirectories
  const rootEntries = fs.readdirSync(uploadsDir, { withFileTypes: true });
  let movedFilesCount = 0;

  for (const entry of rootEntries) {
    if (entry.isFile()) {
      const fileName = entry.name;
      const srcPath = path.join(uploadsDir, fileName);

      let targetFolder = 'products';
      const lower = fileName.toLowerCase();

      if (lower.startsWith('banner') || lower.includes('banner')) {
        targetFolder = 'banners';
      } else if (lower.startsWith('combo') || lower.includes('combo')) {
        targetFolder = 'combos';
      } else if (lower.startsWith('cat_') || lower.startsWith('category') || lower.includes('category')) {
        targetFolder = 'categories';
      } else {
        targetFolder = 'products';
      }

      const destPath = path.join(uploadsDir, targetFolder, fileName);
      try {
        fs.renameSync(srcPath, destPath);
        console.log(`🚚 Moved file: ${fileName} -> /uploads/${targetFolder}/${fileName}`);
        movedFilesCount++;
      } catch (err: any) {
        console.warn(`Could not move ${fileName}:`, err.message);
      }
    }
  }

  console.log(`✓ Total files organized into subfolders: ${movedFilesCount}`);

  // 4. Update Database: Banners
  const banners = await prisma.banner.findMany();
  let updatedBanners = 0;
  for (const b of banners) {
    if (b.imageUrl && b.imageUrl.startsWith('/uploads/') && !b.imageUrl.startsWith('/uploads/banners/')) {
      const fileName = path.basename(b.imageUrl);
      const newUrl = `/uploads/banners/${fileName}`;
      await prisma.banner.update({
        where: { id: b.id },
        data: { imageUrl: newUrl }
      });
      console.log(`Updated Banner [${b.title}]: ${b.imageUrl} -> ${newUrl}`);
      updatedBanners++;
    }
  }
  console.log(`✓ Banners updated in DB: ${updatedBanners}`);

  // 5. Update Database: Product Combos
  const combos = await prisma.productCombo.findMany();
  let updatedCombos = 0;
  for (const c of combos) {
    if (c.image && c.image.startsWith('/uploads/') && !c.image.startsWith('/uploads/combos/')) {
      const fileName = path.basename(c.image);
      const newUrl = `/uploads/combos/${fileName}`;
      await prisma.productCombo.update({
        where: { id: c.id },
        data: { image: newUrl }
      });
      console.log(`Updated Combo [${c.name}]: ${c.image} -> ${newUrl}`);
      updatedCombos++;
    }
  }
  console.log(`✓ Product Combos updated in DB: ${updatedCombos}`);

  // 6. Update Database: Categories
  const categories = await prisma.category.findMany();
  let updatedCategories = 0;
  for (const cat of categories) {
    if (cat.imageUrl && cat.imageUrl.startsWith('/uploads/') && !cat.imageUrl.startsWith('/uploads/categories/')) {
      const fileName = path.basename(cat.imageUrl);
      const newUrl = `/uploads/categories/${fileName}`;
      await prisma.category.update({
        where: { id: cat.id },
        data: { imageUrl: newUrl }
      });
      console.log(`Updated Category [${cat.name}]: ${cat.imageUrl} -> ${newUrl}`);
      updatedCategories++;
    }
  }
  console.log(`✓ Categories updated in DB: ${updatedCategories}`);

  // 7. Update Database: Products
  const products = await prisma.product.findMany();
  let updatedProducts = 0;
  for (const p of products) {
    let changed = false;
    let primaryImage = p.primaryImage;
    let secondaryImage = p.secondaryImage;
    let galleryImages = [...(p.galleryImages || [])];
    let bottomImages = [...(p.bottomImages || [])];

    if (primaryImage && primaryImage.startsWith('/uploads/') && !primaryImage.startsWith('/uploads/products/')) {
      primaryImage = `/uploads/products/${path.basename(primaryImage)}`;
      changed = true;
    }

    if (secondaryImage && secondaryImage.startsWith('/uploads/') && !secondaryImage.startsWith('/uploads/products/')) {
      secondaryImage = `/uploads/products/${path.basename(secondaryImage)}`;
      changed = true;
    }

    galleryImages = galleryImages.map(img => {
      if (img && img.startsWith('/uploads/') && !img.startsWith('/uploads/products/')) {
        changed = true;
        return `/uploads/products/${path.basename(img)}`;
      }
      return img;
    });

    bottomImages = bottomImages.map(img => {
      if (img && img.startsWith('/uploads/') && !img.startsWith('/uploads/products/')) {
        changed = true;
        return `/uploads/products/${path.basename(img)}`;
      }
      return img;
    });

    if (changed) {
      await prisma.product.update({
        where: { id: p.id },
        data: {
          primaryImage,
          secondaryImage,
          galleryImages,
          bottomImages
        }
      });
      console.log(`Updated Product [${p.name}] image paths to /uploads/products/`);
      updatedProducts++;
    }
  }
  console.log(`✓ Products updated in DB: ${updatedProducts}`);

  // 8. Update Database: Product Images
  const productImages = await prisma.productImage.findMany();
  let updatedProductImages = 0;
  for (const pi of productImages) {
    if (pi.url && pi.url.startsWith('/uploads/') && !pi.url.startsWith('/uploads/products/')) {
      const fileName = path.basename(pi.url);
      const newUrl = `/uploads/products/${fileName}`;
      await prisma.productImage.update({
        where: { id: pi.id },
        data: { url: newUrl }
      });
      updatedProductImages++;
    }
  }
  console.log(`✓ ProductImage records updated in DB: ${updatedProductImages}`);

  console.log('🎉 Category-wise uploads migration completed successfully!');
}

run()
  .catch((e) => {
    console.error('Migration failed:', e);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

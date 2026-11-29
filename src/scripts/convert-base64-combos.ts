import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🔍 Checking ProductCombo images in database...');

  // Resolve base uploads directory
  const rootUploads = path.resolve(process.cwd(), 'client/public/uploads');
  const parentUploads = path.resolve(process.cwd(), '../client/public/uploads');
  const uploadsDir = fs.existsSync(rootUploads) ? rootUploads : parentUploads;
  const combosDir = path.join(uploadsDir, 'combos');

  if (!fs.existsSync(combosDir)) {
    fs.mkdirSync(combosDir, { recursive: true });
    console.log(`Created directory: ${combosDir}`);
  }

  const combos = await prisma.productCombo.findMany();
  console.log(`Found ${combos.length} combos in database.`);

  for (const combo of combos) {
    console.log(`\nCombo: ID=${combo.id}, Name="${combo.name}", ProductId=${combo.productId}`);
    if (!combo.image) {
      console.log('  -> No image set.');
      continue;
    }

    if (combo.image.startsWith('data:image/') || combo.image.includes(';base64,')) {
      console.log(`  -> Found base64 image (length=${combo.image.length}). Converting to file...`);
      let base64Data = combo.image;
      let mimeType = 'image/jpeg';
      if (combo.image.includes(';base64,')) {
        const parts = combo.image.split(';base64,');
        mimeType = parts[0].replace('data:', '') || 'image/jpeg';
        base64Data = parts[1];
      }
      const ext = mimeType.split('/')[1] || 'jpg';
      const fileName = `combo-${combo.productId || combo.id}-${Date.now()}.${ext}`;
      const destPath = path.join(combosDir, fileName);

      fs.writeFileSync(destPath, Buffer.from(base64Data, 'base64'));
      console.log(`  ✓ Written file: ${destPath} (${fs.statSync(destPath).size} bytes)`);

      const newUrl = `/uploads/combos/${fileName}`;
      await prisma.productCombo.update({
        where: { id: combo.id },
        data: { image: newUrl }
      });
      console.log(`  ✓ Updated database image path to: ${newUrl}`);
    } else {
      console.log(`  -> Image is already a URL/path: ${combo.image}`);
      // Check if file exists in combos directory
      const fileName = path.basename(combo.image);
      const filePath = path.join(combosDir, fileName);
      if (fs.existsSync(filePath)) {
        console.log(`  ✓ File exists in combos dir: ${filePath}`);
      } else {
        console.log(`  ⚠️ File not found at: ${filePath}`);
      }
    }
  }

  // Also verify all other tables for any lingering base64 images
  // 1. Products
  const products = await prisma.product.findMany();
  const productsDir = path.join(uploadsDir, 'products');
  for (const p of products) {
    let changed = false;
    let pImg = p.primaryImage;
    let sImg = p.secondaryImage;

    if (pImg && (pImg.startsWith('data:image/') || pImg.includes(';base64,'))) {
      const parts = pImg.split(';base64,');
      const ext = (parts[0].replace('data:', '').split('/')[1]) || 'jpg';
      const fileName = `${p.id}-primary-${Date.now()}.${ext}`;
      fs.writeFileSync(path.join(productsDir, fileName), Buffer.from(parts[1], 'base64'));
      pImg = `/uploads/products/${fileName}`;
      changed = true;
    }
    if (sImg && (sImg.startsWith('data:image/') || sImg.includes(';base64,'))) {
      const parts = sImg.split(';base64,');
      const ext = (parts[0].replace('data:', '').split('/')[1]) || 'jpg';
      const fileName = `${p.id}-secondary-${Date.now()}.${ext}`;
      fs.writeFileSync(path.join(productsDir, fileName), Buffer.from(parts[1], 'base64'));
      sImg = `/uploads/products/${fileName}`;
      changed = true;
    }
    if (changed) {
      await prisma.product.update({
        where: { id: p.id },
        data: { primaryImage: pImg, secondaryImage: sImg }
      });
      console.log(`✓ Converted base64 product images for product: ${p.name}`);
    }
  }

  // 2. Banners
  const banners = await prisma.banner.findMany();
  const bannersDir = path.join(uploadsDir, 'banners');
  for (const b of banners) {
    if (b.imageUrl && (b.imageUrl.startsWith('data:image/') || b.imageUrl.includes(';base64,'))) {
      const parts = b.imageUrl.split(';base64,');
      const ext = (parts[0].replace('data:', '').split('/')[1]) || 'png';
      const fileName = `banner-${b.id}-${Date.now()}.${ext}`;
      fs.writeFileSync(path.join(bannersDir, fileName), Buffer.from(parts[1], 'base64'));
      const newUrl = `/uploads/banners/${fileName}`;
      await prisma.banner.update({
        where: { id: b.id },
        data: { imageUrl: newUrl }
      });
      console.log(`✓ Converted base64 banner image for: ${b.title}`);
    }
  }

  console.log('\n🎉 Done checking and converting base64 images!');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());

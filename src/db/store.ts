import {
  Product,
  Category,
  User,
  Address,
  Cart,
  Coupon,
  Order,
  ReturnRequest,
  AuditLog,
  Settings,
  Review
} from './types.js';

class InMemoryStore {
  users: User[] = [
    {
      id: 'usr_1',
      mobile: '+91 9876543210',
      name: 'Mohd Umair',
      email: 'umair@example.com',
      createdAt: '2026-11-20T10:00:00Z'
    }
  ];

  addresses: Address[] = [
    {
      id: 'addr_1',
      userId: 'usr_1',
      fullName: 'Mohd Umair',
      tag: 'Home',
      phone: '+91 9876543210',
      addressLine: 'Flat 402, Green Valley Apartments, MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001',
      isDefault: true
    }
  ];

  categories: Category[] = [
    { id: 'cat_tablets', name: 'Tablets', slug: 'tablets', count: 28 },
    { id: 'cat_syrups', name: 'Syrups and juices', slug: 'syrups-and-juices', count: 76 },
    { id: 'cat_powders', name: 'Powders', slug: 'powders', count: 57 },
    { id: 'cat_combos', name: 'Combos', slug: 'combos', count: 102 }
  ];

  products: Product[] = [
    {
      id: 'prod_1',
      slug: 'glucocare-forte-diabetes-care',
      sku: 'MED-GLU-001',
      name: 'Glucocare Forte',
      shortBenefit: 'Supports healthy blood sugar & glucose metabolism',
      category: 'Diabetes care',
      categoryId: 'cat_tablets',
      dosageForm: 'Tablets',
      brand: 'AyuLife Labs',
      manufacturer: 'AyuLife Pharmaceuticals Ltd. Plot 45, Biotech Park, Hyderabad',
      packSize: '60 tablets',
      mrp: 600,
      price: 528,
      discountPercent: 12,
      rating: 4.5,
      reviewCount: 120,
      stock: 120,
      isRxRequired: false,
      isReturnable: true,
      returnDays: 7,
      status: 'Published',
      primaryImage: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
      secondaryImage: 'https://images.unsplash.com/photo-1585435557343-3b092031a831?w=600&auto=format&fit=crop&q=80',
      galleryImages: [
        'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1585435557343-3b092031a831?w=600&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1471864190281-a93a3070b6de?w=600&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1576075796033-848c2a5f3696?w=600&auto=format&fit=crop&q=80'
      ],
      description: 'Glucocare Forte is an advanced herbal formulation designed to support healthy glycemic balance. Rich in standardized extracts of Gymnema Sylvestre, Karela, and Jamun seed, it aids natural pancreatic function and glucose utilization.',
      uses: [
        'Helps maintain healthy blood sugar levels within normal range',
        'Promotes glucose uptake in peripheral tissues',
        'Supports pancreatic beta cell health and insulin sensitivity',
        'Provides antioxidant protection against advanced glycation end-products'
      ],
      directions: 'Take 1 tablet twice daily 30 minutes before meals with warm water, or as advised by your healthcare physician.',
      composition: 'Gymnema Sylvestre Extract (75% Gymnemic Acids) 250mg, Momordica Charantia (Karela) 150mg, Eugenia Jambolana (Jamun) 100mg, Cinnamomum Zeylanicum 50mg.',
      sideEffects: 'Generally well tolerated. Mild hypoglycemia may occur if taken concurrently with prescription oral antidiabetic agents without dose adjustment.',
      warnings: 'Consult your physician if you are pregnant, nursing, or taking prescription anti-diabetic medications.',
      storage: 'Store in a cool, dry place away from direct sunlight and moisture. Keep bottle tightly closed.',
      substitutes: [
        {
          id: 'prod_sub_1',
          name: 'DiaBalance Herbal Tabs',
          brand: 'HerbMed',
          price: 499,
          image: 'https://images.unsplash.com/photo-1584017911766-d451b3d0e843?w=300&auto=format&fit=crop&q=80',
          slug: 'glucocare-forte-diabetes-care'
        },
        {
          id: 'prod_sub_2',
          name: 'SugarRegulate Max',
          brand: 'CarePlus',
          price: 540,
          image: 'https://images.unsplash.com/photo-1550572017-ed200f5e5a43?w=300&auto=format&fit=crop&q=80',
          slug: 'glucocare-forte-diabetes-care'
        },
        {
          id: 'prod_sub_3',
          name: 'GlucoShield Pure',
          brand: 'Vedanta Health',
          price: 515,
          image: 'https://images.unsplash.com/photo-1587854692152-cbe660dbde88?w=300&auto=format&fit=crop&q=80',
          slug: 'glucocare-forte-diabetes-care'
        }
      ],
      createdAt: '2026-11-19T08:00:00Z',
      updatedAt: '2026-11-19T08:00:00Z'
    },
    {
      id: 'prod_2',
      slug: 'cardiopure-omega-heart-health',
      sku: 'MED-CRD-002',
      name: 'Cardiopure Omega',
      shortBenefit: 'Promotes cardiovascular & arterial health',
      category: 'Heart health',
      categoryId: 'cat_tablets',
      dosageForm: 'Tablets',
      brand: 'CardioLife',
      manufacturer: 'Zenith BioPharm Inc., GIDC Industrial Estate, Ahmedabad',
      packSize: '60 capsules',
      mrp: 640,
      price: 560,
      discountPercent: 13,
      rating: 4.5,
      reviewCount: 120,
      stock: 8, // Low stock badge
      isRxRequired: false,
      isReturnable: true,
      returnDays: 7,
      status: 'Published',
      primaryImage: 'https://images.unsplash.com/photo-1585435557343-3b092031a831?w=600&auto=format&fit=crop&q=80',
      secondaryImage: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
      galleryImages: [
        'https://images.unsplash.com/photo-1585435557343-3b092031a831?w=600&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1471864190281-a93a3070b6de?w=600&auto=format&fit=crop&q=80'
      ],
      description: 'Triple strength pure molecularly distilled fish oil capsules delivering optimal EPA and DHA ratios for maintaining healthy lipid profiles and cardiac wellness.',
      uses: [
        'Supports healthy cardiovascular function and circulation',
        'Aids in maintaining normal triglyceride and cholesterol levels',
        'Promotes vascular flexibility and endothelial integrity'
      ],
      directions: '1 softgel twice daily after meals with a glass of water.',
      composition: 'Total Omega-3 Fatty Acids 1000mg (EPA 500mg, DHA 400mg, Other Omegas 100mg), CoQ10 50mg.',
      sideEffects: 'Occasionally fishy burps. Taking with meals minimizes gastrointestinal discomfort.',
      warnings: 'Individuals on anti-coagulant therapies should consult their physician before use.',
      storage: 'Keep refrigerated after opening or store in a dark, cool spot below 25°C.',
      createdAt: '2026-11-19T08:00:00Z',
      updatedAt: '2026-11-19T08:00:00Z'
    },
    {
      id: 'prod_3',
      slug: 'gastroease-probiotics-digestive-health',
      sku: 'MED-GST-003',
      name: 'GastroEase Probiotics',
      shortBenefit: 'Relieves acidity, bloating and aids gut flora',
      category: 'Digestive health',
      categoryId: 'cat_tablets',
      dosageForm: 'Tablets',
      brand: 'GutHealth Co',
      manufacturer: 'BioFlora Formulations, Sector 5, Manesar, Gurugram',
      packSize: '60 capsules',
      mrp: 520,
      price: 478,
      discountPercent: 8,
      rating: 4.5,
      reviewCount: 120,
      stock: 64,
      isRxRequired: false,
      isReturnable: true,
      returnDays: 7,
      status: 'Published',
      primaryImage: 'https://images.unsplash.com/photo-1471864190281-a93a3070b6de?w=600&auto=format&fit=crop&q=80',
      secondaryImage: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
      galleryImages: [
        'https://images.unsplash.com/photo-1471864190281-a93a3070b6de?w=600&auto=format&fit=crop&q=80'
      ],
      description: 'Broad-spectrum 50 Billion CFU multi-strain probiotic blend with prebiotic fiber (FOS) to restore natural gut microbiome balance, soothe bloating, and enhance nutrient absorption.',
      uses: [
        'Relieves occasional gas, acidity, indigestion and abdominal bloating',
        'Supports healthy intestinal flora following antibiotic treatments',
        'Enhances immune defense by nourishing gut-associated lymphoid tissue'
      ],
      directions: '1 capsule daily morning on an empty stomach or before bed.',
      composition: 'Lactobacillus acidophilus, Bifidobacterium lactis, Lactobacillus rhamnosus, Fructooligosaccharides (FOS) 100mg.',
      sideEffects: 'Mild transient flatulence during the first 2-3 days of probiotic colonization.',
      warnings: 'Do not exceed suggested dose. Safe for long term digestive wellness.',
      storage: 'Store in a dry location below 20°C. Reseal tightly after each use.',
      createdAt: '2026-11-19T08:00:00Z',
      updatedAt: '2026-11-19T08:00:00Z'
    },
    {
      id: 'prod_4',
      slug: 'femina-vital-calcium-womens-health',
      sku: 'MED-WMN-004',
      name: 'Femina Vital Calcium + D3',
      shortBenefit: 'Bone density and hormonal balance support',
      category: "Women's health",
      categoryId: 'cat_tablets',
      dosageForm: 'Tablets',
      brand: 'HerWellness',
      manufacturer: 'Athena Pharma Labs, Solan Industrial Area, Himachal Pradesh',
      packSize: '60 tablets',
      mrp: 650,
      price: 578,
      discountPercent: 11,
      rating: 4.5,
      reviewCount: 120,
      stock: 0, // Out of stock badge
      isRxRequired: false,
      isReturnable: true,
      returnDays: 7,
      status: 'Published',
      primaryImage: 'https://images.unsplash.com/photo-1576075796033-848c2a5f3696?w=600&auto=format&fit=crop&q=80',
      secondaryImage: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
      galleryImages: [
        'https://images.unsplash.com/photo-1576075796033-848c2a5f3696?w=600&auto=format&fit=crop&q=80'
      ],
      description: 'Comprehensive bone mineral complex featuring bioavailable Calcium Citrate Malate, Vitamin D3, Vitamin K2-7, and Magnesium to safeguard bone density and combat age-related osteopenia.',
      uses: [
        'Helps build and maintain strong bones and teeth',
        'Enhances dietary calcium absorption and prevents arterial calcification',
        'Supports daily energy metabolism and neuromuscular function'
      ],
      directions: '1 tablet twice daily after meals, preferably with breakfast and dinner.',
      composition: 'Calcium Citrate Malate 1250mg eq. to elemental Calcium 250mg, Vitamin D3 400 IU, Vitamin K2-7 55mcg, Magnesium Oxide 100mg.',
      sideEffects: 'None reported at recommended dietary intake dosages.',
      warnings: 'Patients with history of kidney stones should consult physician.',
      storage: 'Store in a dry place. Protect from moisture and excessive heat.',
      createdAt: '2026-11-19T08:00:00Z',
      updatedAt: '2026-11-19T08:00:00Z'
    },
    {
      id: 'prod_5',
      slug: 'fleximove-joint-care-pain-relief',
      sku: 'MED-PAIN-005',
      name: 'FlexiMove Joint Care',
      shortBenefit: 'Relief from joint stiffness and inflammation',
      category: 'Pain relief',
      categoryId: 'cat_tablets',
      dosageForm: 'Tablets',
      brand: 'OrthoLife',
      manufacturer: 'Apex Remedies, Peenya Industrial Stage 3, Bengaluru',
      packSize: '60 tablets',
      mrp: 610,
      price: 547,
      discountPercent: 10,
      rating: 4.5,
      reviewCount: 120,
      stock: 300,
      isRxRequired: false,
      isReturnable: true,
      returnDays: 7,
      status: 'Published',
      primaryImage: 'https://images.unsplash.com/photo-1584017911766-d451b3d0e843?w=600&auto=format&fit=crop&q=80',
      secondaryImage: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
      galleryImages: [
        'https://images.unsplash.com/photo-1584017911766-d451b3d0e843?w=600&auto=format&fit=crop&q=80'
      ],
      description: 'Synergistic botanical joint comfort complex blending Boswellia Serrata, Glucosamine Sulfate, MSM, and Curcumin extract to cushion cartilage and ease joint stiffness.',
      uses: [
        'Relieves joint pain, morning stiffness and knee soreness',
        'Promotes synovial fluid lubrication and cartilage regeneration',
        'Supports athletic mobility and joint flexibility'
      ],
      directions: 'Take 1 tablet twice daily with meals.',
      composition: 'Glucosamine Sulfate 750mg, MSM 250mg, Boswellia Serrata (65% Boswellic Acid) 100mg, Curcumin 95% 50mg.',
      sideEffects: 'Mild digestive upset may occur if taken on an empty stomach.',
      warnings: 'Contains shell-fish derived ingredients; not suitable for shellfish allergic individuals.',
      storage: 'Keep bottle sealed and store below 25°C.',
      createdAt: '2026-11-19T08:00:00Z',
      updatedAt: '2026-11-19T08:00:00Z'
    },
    {
      id: 'prod_6',
      slug: 'immunoshield-vitamin-c-immunity',
      sku: 'MED-IMM-006',
      name: 'ImmunoShield Vitamin C + Zinc',
      shortBenefit: 'Daily antioxidant defense against infections',
      category: 'Immunity',
      categoryId: 'cat_tablets',
      dosageForm: 'Tablets',
      brand: 'Vigour Labs',
      manufacturer: 'Vigour BioSciences, Phase 2 Okhla Industrial Area, New Delhi',
      packSize: '60 effervescent tablets',
      mrp: 500,
      price: 457,
      discountPercent: 9,
      rating: 4.5,
      reviewCount: 120,
      stock: 45,
      isRxRequired: false,
      isReturnable: true,
      returnDays: 7,
      status: 'Published',
      primaryImage: 'https://images.unsplash.com/photo-1550572017-ed200f5e5a43?w=600&auto=format&fit=crop&q=80',
      secondaryImage: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
      galleryImages: [
        'https://images.unsplash.com/photo-1550572017-ed200f5e5a43?w=600&auto=format&fit=crop&q=80'
      ],
      description: 'Zesty orange flavored effervescent immune booster packed with 1000mg natural Amla-derived Vitamin C, Zinc, and Vitamin D3 for rapid absorption and daily defense.',
      uses: [
        'Provides cellular defense against viral pathogens and oxidative stress',
        'Accelerates recovery during seasonal cough, cold, and flu',
        'Maintains collagen production and skin barrier vitality'
      ],
      directions: 'Drop 1 tablet into 200ml water, wait until completely dissolved, and drink immediately.',
      composition: 'Phyllanthus Emblica (Amla) Extract 1000mg providing Ascorbic Acid 500mg, Elemental Zinc 12mg, Vitamin D3 400 IU.',
      sideEffects: 'None known. Excellent digestive tolerance.',
      warnings: 'Do not swallow tablet directly. Always dissolve in water.',
      storage: 'Keep tube securely capped to prevent air moisture exposure.',
      createdAt: '2026-11-19T08:00:00Z',
      updatedAt: '2026-11-19T08:00:00Z'
    },
    {
      id: 'prod_7',
      slug: 'dermaglow-herbal-serum-skin-care',
      sku: 'MED-SKN-007',
      name: 'DermaGlow Herbal Serum',
      shortBenefit: 'Clears blemishes and nourishes skin barrier',
      category: 'Skin care',
      categoryId: 'cat_syrups',
      dosageForm: 'Syrups and juices',
      brand: 'DermaPure',
      manufacturer: 'Kaya Herbs Pvt Ltd, Haridwar Industrial Estate, Uttarakhand',
      packSize: '200 ml',
      mrp: 590,
      price: 528,
      discountPercent: 10,
      rating: 4.5,
      reviewCount: 120,
      stock: 12, // Low stock badge
      isRxRequired: false,
      isReturnable: true,
      returnDays: 7,
      status: 'Published',
      primaryImage: 'https://images.unsplash.com/photo-1587854692152-cbe660dbde88?w=600&auto=format&fit=crop&q=80',
      secondaryImage: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
      galleryImages: [
        'https://images.unsplash.com/photo-1587854692152-cbe660dbde88?w=600&auto=format&fit=crop&q=80'
      ],
      description: 'Purifying Ayurvedic oral syrup formulated with Neem, Manjistha, and Khadir to detoxify blood from within, target hormonal acne, and restore natural skin radiance.',
      uses: [
        'Internal blood cleanser for stubborn acne, pimples, and boils',
        'Soothes skin inflammation, eczema flare-ups and redness',
        'Enhances skin tone clarity and natural collagen health'
      ],
      directions: '10ml (2 teaspoons) twice daily after meals with equal quantity of water.',
      composition: 'Rubia Cordifolia (Manjistha) 300mg, Azadirachta Indica (Neem) 250mg, Acacia Catechu (Khadir) 200mg, Hemidesmus Indicus (Sariva) 150mg.',
      sideEffects: 'None known when consumed within prescribed therapeutic dose.',
      warnings: 'Shake well before use. Not recommended for pregnant women without medical advice.',
      storage: 'Store in cool place. Avoid direct sunlight. Keep out of reach of children.',
      createdAt: '2026-11-19T08:00:00Z',
      updatedAt: '2026-11-19T08:00:00Z'
    },
    {
      id: 'prod_8',
      slug: 'sinusrelief-fever-and-cold',
      sku: 'MED-CLD-008',
      name: 'SinusRelief Paracetamol + Phenylephrine',
      shortBenefit: 'Fast multi-symptom fever & congestion relief',
      category: 'Fever and cold',
      categoryId: 'cat_tablets',
      dosageForm: 'Tablets',
      brand: 'PharmaCure',
      manufacturer: 'CureAll Pharmaceuticals, Baddi, Himachal Pradesh',
      packSize: '20 tablets',
      mrp: 240,
      price: 212,
      discountPercent: 12,
      rating: 4.5,
      reviewCount: 120,
      stock: 77,
      isRxRequired: false,
      isReturnable: false, // Medicine not returnable once opened
      returnDays: 0,
      status: 'Published',
      primaryImage: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
      secondaryImage: 'https://images.unsplash.com/photo-1585435557343-3b092031a831?w=600&auto=format&fit=crop&q=80',
      galleryImages: [
        'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80'
      ],
      description: 'Rapid-acting dual relief medication targeting fever, throbbing headache, sinus pressure, body aches, and nasal blockage with daytime non-drowsy formulation.',
      uses: [
        'Fast reduction of elevated body temperature and chills',
        'Relieves stuffy nose, sinus congestion and runny nose',
        'Alleviates muscular aches and body fatigue'
      ],
      directions: '1 tablet every 6 to 8 hours as needed. Do not exceed 4 tablets in 24 hours.',
      composition: 'Paracetamol IP 500mg, Phenylephrine Hydrochloride IP 5mg, Caffeine Anhydrous IP 30mg.',
      sideEffects: 'Mild restlessness or mild nausea in rare cases.',
      warnings: 'Do not take with other Paracetamol containing preparations. Contraindicated in severe hypertension.',
      storage: 'Store protected from light and moisture at a temperature not exceeding 30°C.',
      createdAt: '2026-11-19T08:00:00Z',
      updatedAt: '2026-11-19T08:00:00Z'
    }
  ];

  reviews: Review[] = [
    {
      id: 'rev_1',
      productId: 'prod_1',
      userId: 'usr_1',
      userName: 'Dr. Ramesh Sharma',
      rating: 5,
      text: 'Extremely good formulation. Observed genuine improvement in HbA1c in 3 months of consistent use alongside diet control.',
      isVerified: true,
      createdAt: '2026-11-10T14:22:00Z'
    },
    {
      id: 'rev_2',
      productId: 'prod_1',
      userName: 'Anita Nair',
      rating: 4,
      text: 'Prompt delivery and safe packaging. Very gentle on the stomach and effectively curbs sugar cravings.',
      isVerified: true,
      createdAt: '2026-11-14T09:15:00Z'
    },
    {
      id: 'rev_3',
      productId: 'prod_1',
      userName: 'Praveen Joshi',
      rating: 4,
      text: 'High quality genuine medicine. Recommended by my nutritionist.',
      isVerified: true,
      createdAt: '2026-11-18T16:40:00Z'
    }
  ];

  coupons: Coupon[] = [
    {
      id: 'cpn_1',
      code: 'WELCOME50',
      type: 'flat',
      value: 50,
      minOrder: 499,
      scope: 'all',
      startsAt: '2026-11-01T00:00:00Z',
      endsAt: '2026-12-31T23:59:59Z',
      usageLimit: 5000,
      usedCount: 320,
      perUserLimit: 1,
      isActive: true
    },
    {
      id: 'cpn_2',
      code: 'HEALTH15',
      type: 'percentage',
      value: 15,
      maxDiscount: 150,
      minOrder: 799,
      scope: 'all',
      startsAt: '2026-11-01T00:00:00Z',
      endsAt: '2026-12-31T23:59:59Z',
      usageLimit: 2000,
      usedCount: 450,
      perUserLimit: 2,
      isActive: true
    },
    {
      id: 'cpn_3',
      code: 'FREESHIP',
      type: 'free_delivery',
      value: 40,
      minOrder: 399,
      scope: 'all',
      startsAt: '2026-11-01T00:00:00Z',
      endsAt: '2026-12-31T23:59:59Z',
      usageLimit: 10000,
      usedCount: 1200,
      perUserLimit: 3,
      isActive: true
    }
  ];

  carts: Map<string, Cart> = new Map();

  orders: Order[] = [
    {
      id: 'ord_101',
      orderNumber: 'ORD-98241',
      userId: 'usr_1',
      customerName: 'Mohd Umair',
      customerMobile: '+91 9876543210',
      items: [
        {
          productId: 'prod_1',
          name: 'Glucocare Forte',
          price: 528,
          mrp: 600,
          quantity: 2,
          image: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
          isReturnable: true
        }
      ],
      address: {
        id: 'addr_1',
        userId: 'usr_1',
        fullName: 'Mohd Umair',
        tag: 'Home',
        phone: '+91 9876543210',
        addressLine: 'Flat 402, Green Valley Apartments, MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
        isDefault: true
      },
      subtotal: 1056,
      couponDiscount: 50,
      couponCode: 'WELCOME50',
      deliveryFee: 0,
      codFee: 0,
      total: 1006,
      paymentMethod: 'UPI',
      paymentStatus: 'Paid',
      courier: 'Delhivery',
      awbNumber: 'DEL-9281748192',
      courierTrackingUrl: 'https://www.delhivery.com/track/package/DEL-9281748192',
      status: 'Shipped',
      placedAt: '2026-11-21T09:30:00Z',
      expectedDeliveryDate: '24 Nov 2026',
      timeline: [
        {
          status: 'Confirmed',
          title: 'Order placed',
          description: '21 Nov 2026, 09:30 AM',
          timestamp: '2026-11-21T09:30:00Z',
          completed: true
        },
        {
          status: 'Confirmed',
          title: 'Confirmed',
          description: '21 Nov 2026, 09:32 AM',
          timestamp: '2026-11-21T09:32:00Z',
          completed: true
        },
        {
          status: 'Packed',
          title: 'Packed',
          description: '21 Nov 2026, 02:15 PM',
          timestamp: '2026-11-21T14:15:00Z',
          completed: true
        },
        {
          status: 'Shipped',
          title: 'Shipped',
          description: 'Courier: Delhivery · AWB DEL-9281748192',
          timestamp: '2026-11-22T08:00:00Z',
          completed: true,
          isCurrent: true
        },
        {
          status: 'In transit',
          title: 'In transit',
          description: 'Hub: Bengaluru Sorting Center',
          timestamp: '2026-11-22T15:00:00Z',
          completed: false
        },
        {
          status: 'Out for delivery',
          title: 'Out for delivery',
          description: 'Expected today',
          timestamp: '',
          completed: false
        },
        {
          status: 'Delivered',
          title: 'Delivered',
          description: 'Expected by 24 Nov 2026',
          timestamp: '',
          completed: false
        }
      ]
    },
    {
      id: 'ord_102',
      orderNumber: 'ORD-98240',
      userId: 'usr_2',
      customerName: 'Suresh Kumar',
      customerMobile: '+91 9811223344',
      items: [
        {
          productId: 'prod_2',
          name: 'Cardiopure Omega',
          price: 560,
          mrp: 640,
          quantity: 1,
          image: 'https://images.unsplash.com/photo-1585435557343-3b092031a831?w=600&auto=format&fit=crop&q=80',
          isReturnable: true
        }
      ],
      address: {
        id: 'addr_2',
        userId: 'usr_2',
        fullName: 'Suresh Kumar',
        tag: 'Home',
        phone: '+91 9811223344',
        addressLine: '12 Sector 14',
        city: 'Gurugram',
        state: 'Haryana',
        pincode: '122001',
        isDefault: true
      },
      subtotal: 560,
      couponDiscount: 0,
      deliveryFee: 0,
      codFee: 49,
      total: 609,
      paymentMethod: 'Cash on delivery',
      paymentStatus: 'Pending',
      courier: 'Shiprocket',
      awbNumber: 'SR-78392109',
      courierTrackingUrl: 'https://shiprocket.co/tracking/SR-78392109',
      status: 'Packed',
      placedAt: '2026-11-21T11:15:00Z',
      expectedDeliveryDate: '25 Nov 2026',
      timeline: [
        {
          status: 'Confirmed',
          title: 'Order placed',
          description: '21 Nov 2026, 11:15 AM',
          timestamp: '2026-11-21T11:15:00Z',
          completed: true
        },
        {
          status: 'Confirmed',
          title: 'Confirmed',
          description: '21 Nov 2026, 11:16 AM',
          timestamp: '2026-11-21T11:16:00Z',
          completed: true
        },
        {
          status: 'Packed',
          title: 'Packed',
          description: '21 Nov 2026, 04:30 PM',
          timestamp: '2026-11-21T16:30:00Z',
          completed: true,
          isCurrent: true
        },
        {
          status: 'Shipped',
          title: 'Shipped',
          description: 'Ready for courier handover',
          timestamp: '',
          completed: false
        },
        {
          status: 'In transit',
          title: 'In transit',
          description: '',
          timestamp: '',
          completed: false
        },
        {
          status: 'Out for delivery',
          title: 'Out for delivery',
          description: '',
          timestamp: '',
          completed: false
        },
        {
          status: 'Delivered',
          title: 'Delivered',
          description: 'Expected by 25 Nov 2026',
          timestamp: '',
          completed: false
        }
      ]
    },
    {
      id: 'ord_103',
      orderNumber: 'ORD-98239',
      userId: 'usr_3',
      customerName: 'Pooja Reddy',
      customerMobile: '+91 9988776655',
      items: [
        {
          productId: 'prod_3',
          name: 'GastroEase Probiotics',
          price: 478,
          mrp: 520,
          quantity: 2,
          image: 'https://images.unsplash.com/photo-1471864190281-a93a3070b6de?w=600&auto=format&fit=crop&q=80',
          isReturnable: true
        }
      ],
      address: {
        id: 'addr_3',
        userId: 'usr_3',
        fullName: 'Pooja Reddy',
        tag: 'Home',
        phone: '+91 9988776655',
        addressLine: 'Road No 36, Jubilee Hills',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500033',
        isDefault: true
      },
      subtotal: 956,
      couponDiscount: 0,
      deliveryFee: 0,
      codFee: 0,
      total: 956,
      paymentMethod: 'UPI',
      paymentStatus: 'Paid',
      courier: 'Delhivery',
      awbNumber: 'DEL-88992211',
      courierTrackingUrl: 'https://www.delhivery.com/track/package/DEL-88992211',
      status: 'Delivered',
      placedAt: '2026-11-18T10:00:00Z',
      expectedDeliveryDate: '21 Nov 2026',
      timeline: [
        { status: 'Confirmed', title: 'Order placed', description: '18 Nov 2026, 10:00 AM', timestamp: '2026-11-18T10:00:00Z', completed: true },
        { status: 'Confirmed', title: 'Confirmed', description: '18 Nov 2026, 10:05 AM', timestamp: '2026-11-18T10:05:00Z', completed: true },
        { status: 'Packed', title: 'Packed', description: '18 Nov 2026, 01:20 PM', timestamp: '2026-11-18T13:20:00Z', completed: true },
        { status: 'Shipped', title: 'Shipped', description: 'Courier: Delhivery', timestamp: '2026-11-19T09:00:00Z', completed: true },
        { status: 'In transit', title: 'In transit', description: 'Hub: Hyderabad', timestamp: '2026-11-20T12:00:00Z', completed: true },
        { status: 'Out for delivery', title: 'Out for delivery', description: 'Agent out for delivery', timestamp: '2026-11-21T08:30:00Z', completed: true },
        { status: 'Delivered', title: 'Delivered', description: 'Delivered to customer on 21 Nov 2026', timestamp: '2026-11-21T14:45:00Z', completed: true, isCurrent: true }
      ]
    }
  ];

  returnRequests: ReturnRequest[] = [];

  auditLogs: AuditLog[] = [
    {
      id: 'log_1',
      adminName: 'Admin System',
      action: 'INIT',
      entity: 'Platform',
      entityId: 'system',
      details: 'Platform initialized with catalog seed data.',
      ip: '127.0.0.1',
      timestamp: '2026-11-20T00:00:00Z'
    }
  ];

  settings: Settings = {
    codFee: 49,
    freeDeliveryThreshold: 500,
    defaultDeliveryFee: 40,
    maxCodOrderValue: 5000,
    defaultReturnWindowDays: 7,
    defaultCourier: 'Delhivery'
  };
}

export const store = new InMemoryStore();

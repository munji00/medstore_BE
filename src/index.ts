import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';

import productsRouter from './routes/products.js';
import cartRouter from './routes/cart.js';
import authRouter from './routes/auth.js';
import addressRouter from './routes/address.js';
import couponsRouter from './routes/coupons.js';
import ordersRouter from './routes/orders.js';
import returnsRouter from './routes/returns.js';
import adminRouter from './routes/admin.js';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({
  origin: true,
  credentials: true
}));

app.use(express.json());
app.use(cookieParser());

// Request logger for observability
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'MedStore API',
    version: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

// API v1 routes
app.use('/api/v1', productsRouter);
app.use('/api/v1/cart', cartRouter);
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/me/addresses', addressRouter);
app.use('/api/v1/coupons', couponsRouter);
app.use('/api/v1/orders', ordersRouter);
app.use('/api/v1/returns', returnsRouter);
app.use('/api/v1/admin', adminRouter);

app.listen(PORT, () => {
  console.log(`MedStore API Server running on port ${PORT}`);
});

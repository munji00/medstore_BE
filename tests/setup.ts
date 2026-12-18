// Test environment configuration and mocks
process.env.NODE_ENV = 'test';
process.env.PORT = '5001';
process.env.DATABASE_URL = 'postgresql://medstore_user:medstore_pass@localhost:5432/medstore_db';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.SMS_PROVIDER = 'mock';
process.env.JWT_SECRET = 'test-secret-key-1234567890';

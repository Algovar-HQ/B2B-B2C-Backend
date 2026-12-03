process.env.NODE_ENV ??= 'test';
process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/b2b_b2c_test';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-minimum-32-characters-long';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-minimum-32-characters-long';
process.env.SWAGGER_ENABLED ??= 'true';

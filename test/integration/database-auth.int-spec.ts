import { Test, type TestingModule } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';
import { AuthService } from '../../src/modules/auth/auth.service';
import { ErrorCode } from '../../src/common/errors/error-codes';
import { AppException } from '../../src/common/errors/app.exception';

describe('PostgreSQL & Auth Integration (int)', () => {
  let moduleRef: TestingModule | undefined;
  let prisma: PrismaService;
  let authService: AuthService;
  const testEmail = `int-${Date.now()}@example.com`;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
    authService = moduleRef.get(AuthService);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.user.deleteMany({ where: { email: testEmail } });
    }
    if (moduleRef) {
      await moduleRef.close();
    }
  });

  it('verifies PostgreSQL connectivity through PrismaService', async () => {
    const check = await prisma.checkConnection();
    expect(check.status).toBe('up');
    expect(check.latency_ms).toBeGreaterThanOrEqual(0);
  });

  it('persists user registration, rotates refresh tokens, and revokes family on reuse', async () => {
    const registered = await authService.register(
      {
        email: testEmail,
        password: 'IntegrationPass123!',
        full_name: 'Integration User',
        locale: 'en',
        account_type: 'customer',
        marketing_opt_in: false,
        terms_accepted: true,
      },
      { ipAddress: '127.0.0.1', userAgent: 'jest-integration' },
    );

    if (!registered.tokens) {
      throw new Error('Expected initial tokens on register');
    }

    const rotated = await authService.refresh(registered.tokens.refresh_token, {
      ipAddress: '127.0.0.1',
      userAgent: 'jest-integration',
    });

    if (!rotated.tokens) {
      throw new Error('Expected rotated tokens on refresh');
    }

    expect(rotated.tokens.refresh_token).not.toBe(registered.tokens.refresh_token);

    await expect(
      authService.refresh(registered.tokens.refresh_token, {
        ipAddress: '127.0.0.1',
        userAgent: 'attacker',
      }),
    ).rejects.toMatchObject({
      code: ErrorCode.TOKEN_REUSE_DETECTED,
    });

    try {
      await authService.refresh(rotated.tokens.refresh_token, {
        ipAddress: '127.0.0.1',
        userAgent: 'jest-integration',
      });
      fail('Expected rotated token to be revoked after reuse');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).code).toBe(ErrorCode.TOKEN_REUSE_DETECTED);
    }
  });
});

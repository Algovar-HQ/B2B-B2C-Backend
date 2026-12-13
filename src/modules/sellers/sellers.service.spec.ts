import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type PrismaService } from '../../database/prisma.service';
import { type AuthService } from '../auth/auth.service';
import { type DocumentsService } from '../documents/documents.service';
import { type EmailService } from '../notifications/email.service';
import { type SmsService } from '../notifications/sms.service';
import { SellersService } from './sellers.service';

describe('SellersService', () => {
  const config = {
    mfaEncryptionKey: 'test-mfa-encryption-key-minimum-32-chars',
  } as AppConfigService;

  const emailService = {
    sendSellerInvitationEmail: jest.fn(() => Promise.resolve()),
  } as unknown as EmailService;

  const smsService = {
    sendSellerInvitationSms: jest.fn(() => Promise.resolve()),
  } as unknown as SmsService;

  it('rejects store creation when neither email nor phone is verified', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 1n,
          emailVerifiedAt: null,
          phoneVerifiedAt: null,
          isActive: true,
        }),
      },
    } as unknown as PrismaService;

    const service = new SellersService(prisma, config, emailService, smsService);

    try {
      await service.createSeller('1', {
        legal_name: 'Unverified Store Ltd',
        store_name: 'Unverified Store',
        store_slug: 'unverified-store',
        country_code: 'BD',
        default_currency_code: 'BDT',
        b2b_min_order_value: '0.00',
        b2b_min_order_currency_code: 'BDT',
        terms_accepted: true,
      });
      fail('Expected FORBIDDEN');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      expect((error as AppException).code).toBe(ErrorCode.FORBIDDEN);
    }
  });

  it('enforces 1 store per user when user already belongs to a store', async () => {
    const now = new Date();
    const tx = {
      sellerMember: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 55n }),
      },
      seller: {
        findUnique: jest.fn<() => Promise<null>>().mockResolvedValue(null),
      },
    };

    const prisma = {
      user: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 1n,
          emailVerifiedAt: now,
          phoneVerifiedAt: null,
          isActive: true,
        }),
      },
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const service = new SellersService(prisma, config, emailService, smsService);

    try {
      await service.createSeller('1', {
        legal_name: 'Second Store Ltd',
        store_name: 'Second Store',
        store_slug: 'second-store',
        country_code: 'BD',
        default_currency_code: 'BDT',
        b2b_min_order_value: '0.00',
        b2b_min_order_currency_code: 'BDT',
        terms_accepted: true,
      });
      fail('Expected CONFLICT');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.CONFLICT);
      expect((error as AppException).code).toBe(ErrorCode.CONFLICT);
    }
  });

  it('prevents removing the last active seller_owner from a store', async () => {
    const tx = {
      sellerMember: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 5n,
          sellerId: 100n,
          status: 'active',
          role: { code: 'seller_owner' },
        }),
        count: jest.fn<() => Promise<number>>().mockResolvedValue(0),
        delete: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const service = new SellersService(prisma, config, emailService, smsService);

    await expect(service.removeMember('100', '5', '1')).rejects.toMatchObject({
      code: ErrorCode.BAD_REQUEST,
    });
    expect(tx.sellerMember.delete).not.toHaveBeenCalled();
  });

  it('onboards a new invited staff member in one step with verified contact and tokens', async () => {
    const now = new Date();
    const tx = {
      user: {
        findUnique: jest.fn<() => Promise<null>>().mockResolvedValue(null),
      },
      sellerMember: {
        findUnique: jest.fn<() => Promise<null>>().mockResolvedValue(null),
        create: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 99n,
          sellerId: 10n,
          userId: 55n,
          status: 'active',
          createdAt: now,
          user: {
            id: 55n,
            fullName: 'Staff User',
            email: 'staff@dhakasupply.com',
            phone: null,
          },
          role: {
            id: 3n,
            code: 'seller_staff',
            name: 'Seller Staff',
          },
        }),
      },
      invitation: {
        updateMany: jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 }),
      },
    };

    const prisma = {
      invitation: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 7n,
          sellerId: 10n,
          roleId: 3n,
          email: 'staff@dhakasupply.com',
          phone: null,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 3600_000),
          role: { id: 3n, code: 'seller_staff', name: 'Seller Staff' },
          seller: {
            id: 10n,
            legalName: 'Dhaka Wholesale & Retail Ltd.',
            taxId: null,
            vatNumber: null,
            tradeLicenseNumber: null,
            email: null,
            phone: null,
            addressLine1: null,
            addressLine2: null,
            city: null,
            region: null,
            postalCode: null,
            countryCode: 'BD',
            defaultCurrencyCode: 'BDT',
            defaultLocale: null,
            timezone: null,
            storeName: 'Dhaka Supply Hub',
            storeSlug: 'dhaka-supply-hub',
            logoUrl: null,
            bannerUrl: null,
            description: null,
            b2bMinOrderValue: '0.00',
            b2bMinOrderCurrencyCode: 'BDT',
            payoutHold: false,
            verificationStatus: 'pending',
            rejectionReason: null,
            approvedAt: null,
            createdByUserId: 1n,
            createdAt: now,
            updatedAt: now,
          },
        }),
      },
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const authService = {
      hashPassword: jest.fn<() => Promise<string>>().mockResolvedValue('hashed-password'),
      createAccountWithSessionTx: jest.fn<() => Promise<unknown>>().mockResolvedValue({
        user: {
          id: '55',
          email: 'staff@dhakasupply.com',
          phone: null,
          email_verified_at: now.toISOString(),
          phone_verified_at: null,
          full_name: 'Staff User',
          avatar_url: null,
          locale: 'en',
          mfa_enabled: false,
          marketing_opt_in: false,
          is_active: true,
          roles: ['seller'],
          permissions: ['seller:read'],
          last_login_at: now.toISOString(),
          created_at: now.toISOString(),
          updated_at: now.toISOString(),
        },
        tokens: {
          access_token: 'access-jwt',
          refresh_token: 'refresh-jwt',
          token_type: 'Bearer',
          expires_in: 900,
        },
        sessionId: 12n,
        expiresAt: new Date(Date.now() + 7 * 86400_000),
      }),
      cacheActiveSessionAndUser: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
    } as unknown as AuthService;

    const service = new SellersService(
      prisma,
      config,
      emailService,
      smsService,
      undefined,
      authService,
    );

    const response = await service.onboardInvitation(
      {
        token: 'a'.repeat(32),
        full_name: 'Staff User',
        password: 'Password123!',
        locale: 'en',
        terms_accepted: true,
      },
      { ipAddress: '127.0.0.1', userAgent: 'jest', requestId: 'req-1' },
    );

    expect(response.user.email).toBe('staff@dhakasupply.com');
    expect(response.user.email_verified_at).toBeTruthy();
    expect(response.tokens.access_token).toBe('access-jwt');
    expect(response.seller.store_slug).toBe('dhaka-supply-hub');
    expect(response.member.role_code).toBe('seller_staff');
  });

  it('rejects single-step onboarding when an account with the invited email already exists', async () => {
    const tx = {
      user: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 42n }),
      },
    };

    const prisma = {
      invitation: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 7n,
          sellerId: 10n,
          roleId: 3n,
          email: 'existing@dhakasupply.com',
          phone: null,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 3600_000),
          role: { id: 3n, code: 'seller_staff', name: 'Seller Staff' },
          seller: { id: 10n },
        }),
      },
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const authService = {
      hashPassword: jest.fn<() => Promise<string>>().mockResolvedValue('hashed-password'),
    } as unknown as AuthService;

    const service = new SellersService(
      prisma,
      config,
      emailService,
      smsService,
      undefined,
      authService,
    );

    await expect(
      service.onboardInvitation(
        {
          token: 'a'.repeat(32),
          full_name: 'Existing User',
          password: 'Password123!',
          locale: 'en',
          terms_accepted: true,
        },
        { ipAddress: null, userAgent: null },
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.CONFLICT,
    });
  });

  it('rejects creating a seller invitation when the target email already belongs to an existing user', async () => {
    const tx = {
      seller: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 10n,
          storeName: 'Dhaka Supply Hub',
        }),
      },
      user: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 42n }),
      },
      invitation: {
        create: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const sendInviteEmail = jest.fn(() => Promise.resolve());
    const localEmailService = {
      sendSellerInvitationEmail: sendInviteEmail,
    } as unknown as EmailService;

    const service = new SellersService(prisma, config, localEmailService, smsService);

    await expect(
      service.createInvitation('10', '1', {
        email: 'existing@example.com',
        role_code: 'seller_staff',
        expires_in_hours: 72,
      }),
    ).rejects.toMatchObject({
      code: ErrorCode.CONFLICT,
    });
    expect(tx.invitation.create).not.toHaveBeenCalled();
    expect(sendInviteEmail).not.toHaveBeenCalled();
  });

  it('creates store with attached KYC documents in one call and rolls back stored files on DB error', async () => {
    const now = new Date();
    const tx = {
      sellerMember: {
        findUnique: jest.fn<() => Promise<null>>().mockResolvedValue(null),
        create: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 1n }),
      },
      seller: {
        findUnique: jest.fn<() => Promise<null>>().mockResolvedValue(null),
        create: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 77n,
          legalName: 'Single Call Ltd',
          storeName: 'Single Call',
          storeSlug: 'single-call',
          taxId: null,
          vatNumber: null,
          tradeLicenseNumber: null,
          email: null,
          phone: null,
          addressLine1: null,
          addressLine2: null,
          city: null,
          region: null,
          postalCode: null,
          countryCode: 'BD',
          defaultCurrencyCode: 'BDT',
          defaultLocale: null,
          timezone: null,
          logoUrl: null,
          bannerUrl: null,
          description: null,
          b2bMinOrderValue: '0.00',
          b2bMinOrderCurrencyCode: 'BDT',
          payoutHold: false,
          verificationStatus: 'pending',
          rejectionReason: null,
          termsAcceptedAt: now,
          approvedAt: null,
          createdByUserId: 1n,
          createdAt: now,
          updatedAt: now,
        }),
      },
      role: {
        upsert: jest
          .fn<() => Promise<unknown>>()
          .mockResolvedValue({ id: 2n, code: 'seller_owner' }),
      },
      sellerVerification: {
        create: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 500n }),
      },
    };

    const prisma = {
      user: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 1n,
          emailVerifiedAt: now,
          phoneVerifiedAt: null,
          isActive: true,
        }),
      },
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const cleanupStorageKeys = jest.fn<() => Promise<void>>(() => Promise.resolve());
    const persistOwnerCreationDocumentsTx = jest.fn(
      (
        _tx: unknown,
        _ownerType: string,
        sellerId: bigint,
        _actorId: bigint,
        _prepared: unknown[],
        writtenKeys: string[],
      ) => {
        writtenKeys.push('documents/seller/77/mock.pdf');
        return Promise.resolve([
          {
            id: 901n,
            documentTypeCode: 'seller_trade_license',
            sellerId,
            companyId: null,
            userId: null,
            status: 'pending',
            referenceNumber: null,
            fileName: 'license.pdf',
            storageKey: 'documents/seller/77/mock.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 16n,
            checksumSha256: 'a'.repeat(64),
            issuedOn: null,
            expiresOn: null,
            reviewedByUserId: null,
            reviewedAt: null,
            reviewNote: null,
            replacesDocumentId: null,
            uploadedByUserId: 1n,
            createdAt: now,
            updatedAt: now,
          },
        ]);
      },
    );

    const mockDocsService = {
      prepareOwnerCreationDocuments: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([
        {
          documentTypeCode: 'seller_trade_license',
          validated: {
            fileName: 'license.pdf',
            mimeType: 'application/pdf',
            extension: '.pdf',
            sizeBytes: 16,
            checksumSha256: 'a'.repeat(64),
            buffer: Buffer.from('%PDF-1.4\n'),
          },
        },
      ]),
      persistOwnerCreationDocumentsTx,
      cleanupStorageKeys,
      toDocumentDto: jest.fn((doc: { id: bigint; documentTypeCode: string }) => ({
        id: doc.id.toString(),
        document_type_code: doc.documentTypeCode,
        status: 'pending',
      })),
    } as unknown as DocumentsService;

    const service = new SellersService(
      prisma,
      config,
      emailService,
      smsService,
      undefined,
      undefined,
      mockDocsService,
    );

    const created = await service.createSeller(
      '1',
      {
        legal_name: 'Single Call Ltd',
        store_name: 'Single Call',
        store_slug: 'single-call',
        country_code: 'BD',
        default_currency_code: 'BDT',
        b2b_min_order_value: '0.00',
        b2b_min_order_currency_code: 'BDT',
        terms_accepted: true,
      },
      {
        trade_license: [
          {
            originalname: 'license.pdf',
            mimetype: 'application/pdf',
            size: 16,
            buffer: Buffer.from('%PDF-1.4\n'),
          },
        ],
      },
    );

    expect(created.id).toBe('77');
    expect(created.documents).toHaveLength(1);
    expect(tx.sellerVerification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          profileSnapshot: expect.objectContaining({
            documents: [
              expect.objectContaining({
                id: '901',
                document_type_code: 'seller_trade_license',
              }),
            ],
          }),
        }),
      }),
    );

    // If verification creation fails after writing files, cleanupStorageKeys removes written files
    tx.sellerVerification.create.mockRejectedValueOnce(new Error('DB verification failure'));
    await expect(
      service.createSeller('1', {
        legal_name: 'Single Call Ltd',
        store_name: 'Single Call',
        store_slug: 'single-call',
        country_code: 'BD',
        default_currency_code: 'BDT',
        b2b_min_order_value: '0.00',
        b2b_min_order_currency_code: 'BDT',
        terms_accepted: true,
      }),
    ).rejects.toThrow('DB verification failure');
    expect(cleanupStorageKeys).toHaveBeenCalledWith(['documents/seller/77/mock.pdf']);
  });

  it('auto-generates unique store_slug from store_name when store_slug is omitted', async () => {
    const now = new Date();
    const createdPayloads: Array<{ storeSlug: string }> = [];
    const sellerFindUnique = jest
      .fn<() => Promise<{ id: bigint } | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 10n })
      .mockResolvedValueOnce(null);

    const tx = {
      sellerMember: {
        findUnique: jest.fn<() => Promise<null>>().mockResolvedValue(null),
        create: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 1n }),
      },
      seller: {
        findUnique: sellerFindUnique,
        create: jest.fn(({ data }: { data: { storeSlug: string } }) => {
          createdPayloads.push({ storeSlug: data.storeSlug });
          return Promise.resolve({
            id: BigInt(createdPayloads.length + 10),
            legalName: 'Dhaka Supply Ltd',
            storeName: 'Dhaka Supply & Hub!',
            storeSlug: data.storeSlug,
            taxId: null,
            vatNumber: null,
            tradeLicenseNumber: null,
            email: null,
            phone: null,
            addressLine1: null,
            addressLine2: null,
            city: null,
            region: null,
            postalCode: null,
            countryCode: 'BD',
            defaultCurrencyCode: 'BDT',
            defaultLocale: null,
            timezone: null,
            logoUrl: null,
            bannerUrl: null,
            description: null,
            b2bMinOrderValue: '0.00',
            b2bMinOrderCurrencyCode: 'BDT',
            payoutHold: false,
            verificationStatus: 'pending',
            rejectionReason: null,
            termsAcceptedAt: now,
            approvedAt: null,
            createdByUserId: 1n,
            createdAt: now,
            updatedAt: now,
          });
        }),
      },
      role: {
        upsert: jest
          .fn<() => Promise<unknown>>()
          .mockResolvedValue({ id: 2n, code: 'seller_owner' }),
      },
      sellerVerification: {
        create: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 1n }),
      },
    };

    const prisma = {
      user: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 1n,
          emailVerifiedAt: now,
          phoneVerifiedAt: null,
          isActive: true,
        }),
      },
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const service = new SellersService(prisma, config, emailService, smsService);

    const first = await service.createSeller('1', {
      legal_name: 'Dhaka Supply Ltd',
      store_name: 'Dhaka Supply & Hub!',
      country_code: 'BD',
      default_currency_code: 'BDT',
      b2b_min_order_value: '0.00',
      b2b_min_order_currency_code: 'BDT',
      terms_accepted: true,
    });
    expect(first.store_slug).toBe('dhaka-supply-hub');

    const second = await service.createSeller('2', {
      legal_name: 'Dhaka Supply Ltd',
      store_name: 'Dhaka Supply & Hub!',
      country_code: 'BD',
      default_currency_code: 'BDT',
      b2b_min_order_value: '0.00',
      b2b_min_order_currency_code: 'BDT',
      terms_accepted: true,
    });
    expect(second.store_slug).toMatch(/^dhaka-supply-hub-[0-9a-f]{6}$/);
  });

  it('lists sellers with pagination, search, and verification/country/payout-hold filters', async () => {
    const now = new Date();
    const sellerRow = {
      id: 40n,
      legalName: 'Dhaka Wholesale Ltd.',
      storeName: 'Dhaka Supply Hub',
      storeSlug: 'dhaka-supply-hub',
      taxId: 'TIN-40',
      vatNumber: 'VAT-40',
      tradeLicenseNumber: 'TRAD-40',
      email: 'store@dhakasupply.com',
      phone: '+8801712345678',
      addressLine1: '10 Gulshan Ave',
      addressLine2: null,
      city: 'Dhaka',
      region: 'Dhaka',
      postalCode: '1212',
      countryCode: 'BD',
      defaultCurrencyCode: 'BDT',
      defaultLocale: 'en',
      timezone: 'Asia/Dhaka',
      logoUrl: null,
      bannerUrl: null,
      description: null,
      b2bMinOrderValue: '500.00',
      b2bMinOrderCurrencyCode: 'BDT',
      payoutHold: true,
      verificationStatus: 'approved',
      rejectionReason: null,
      termsAcceptedAt: now,
      approvedAt: now,
      createdByUserId: 2n,
      createdAt: now,
      updatedAt: now,
    };

    const findMany = jest.fn<() => Promise<unknown[]>>().mockResolvedValue([sellerRow]);
    const count = jest.fn<() => Promise<number>>().mockResolvedValue(12);
    const prisma = {
      seller: { findMany, count },
      $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    } as unknown as PrismaService;

    const service = new SellersService(prisma, config, emailService, smsService);
    const result = await service.listSellers({
      page: 1,
      limit: 5,
      search: 'Dhaka',
      verification_status: 'approved',
      country_code: 'BD',
      payout_hold: true,
    });

    expect(findMany).toHaveBeenCalledWith({
      where: {
        AND: [
          {
            OR: [
              { storeName: { contains: 'Dhaka', mode: 'insensitive' } },
              { storeSlug: { contains: 'Dhaka', mode: 'insensitive' } },
              { legalName: { contains: 'Dhaka', mode: 'insensitive' } },
              { email: { contains: 'Dhaka', mode: 'insensitive' } },
              { phone: { contains: 'Dhaka', mode: 'insensitive' } },
              { taxId: { contains: 'Dhaka', mode: 'insensitive' } },
              { vatNumber: { contains: 'Dhaka', mode: 'insensitive' } },
              { tradeLicenseNumber: { contains: 'Dhaka', mode: 'insensitive' } },
            ],
          },
          { verificationStatus: 'approved' },
          { countryCode: 'BD' },
          { payoutHold: true },
        ],
      },
      skip: 0,
      take: 5,
      orderBy: { createdAt: 'desc' },
    });
    expect(count).toHaveBeenCalledTimes(1);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].id).toBe('40');
    expect(result.items[0].payout_hold).toBe(true);
    expect(result.meta).toEqual({
      page: 1,
      limit: 5,
      total: 12,
      total_pages: 3,
    });
  });
});

import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { type PrismaService } from '../../database/prisma.service';
import { type DocumentsService } from '../documents/documents.service';
import { CompaniesService } from './companies.service';

describe('CompaniesService', () => {
  const buyerUser: AuthenticatedUser = {
    id: '1',
    email: 'buyer@apex.com',
    fullName: 'Apex Buyer',
    roles: ['b2b_buyer'],
    permissions: ['company:read', 'company:write'],
    sessionId: '10',
  };

  const otherBuyerUser: AuthenticatedUser = {
    id: '2',
    email: 'other@apex.com',
    fullName: 'Other Buyer',
    roles: ['b2b_buyer'],
    permissions: ['company:read', 'company:write'],
    sessionId: '11',
  };

  const adminUser: AuthenticatedUser = {
    id: '99',
    email: 'admin@example.com',
    fullName: 'Platform Admin',
    roles: ['platform_admin'],
    permissions: ['company:read', 'company:write'],
    sessionId: '99',
  };

  it('rejects company creation when neither email nor phone is verified', async () => {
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

    const service = new CompaniesService(prisma);

    try {
      await service.createCompany('1', {
        legal_name: 'Unverified Corp',
        country_code: 'BD',
        default_currency_code: 'BDT',
      });
      fail('Expected FORBIDDEN');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      expect((error as AppException).code).toBe(ErrorCode.FORBIDDEN);
    }
  });

  it('allows verified b2b_buyer to create one company with pending verification status', async () => {
    const now = new Date();
    const prisma = {
      user: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 1n,
          emailVerifiedAt: now,
          phoneVerifiedAt: null,
          isActive: true,
        }),
      },
      company: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue(null),
        create: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 100n,
          legalName: 'Apex Supplies Ltd',
          tradingName: 'Apex Supplies',
          taxId: null,
          vatNumber: null,
          tradeLicenseNumber: null,
          email: null,
          phone: null,
          isTaxExempt: false,
          verificationStatus: 'pending',
          rejectionReason: null,
          verifiedByUserId: null,
          verifiedAt: null,
          createdByUserId: 1n,
          createdAt: now,
          updatedAt: now,
        }),
      },
    } as unknown as PrismaService;

    const service = new CompaniesService(prisma);
    const company = await service.createCompany('1', {
      legal_name: 'Apex Supplies Ltd',
      trading_name: 'Apex Supplies',
      country_code: 'BD',
      default_currency_code: 'BDT',
    });

    expect(company.id).toBe('100');
    expect(company.verification_status).toBe('pending');
    expect(company.created_by_user_id).toBe('1');
  });

  it('rejects creating a second company for the same user with 409 CONFLICT', async () => {
    const now = new Date();
    const prisma = {
      user: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 1n,
          emailVerifiedAt: now,
          phoneVerifiedAt: null,
          isActive: true,
        }),
      },
      company: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 100n }),
        create: jest.fn(),
      },
    } as unknown as PrismaService;

    const service = new CompaniesService(prisma);

    try {
      await service.createCompany('1', {
        legal_name: 'Second Company Ltd',
        country_code: 'BD',
        default_currency_code: 'BDT',
      });
      fail('Expected CONFLICT');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.CONFLICT);
      expect((error as AppException).code).toBe(ErrorCode.CONFLICT);
    }
  });

  it('allows owner or platform admin to read company, and blocks other users', async () => {
    const now = new Date();
    const companyRecord = {
      id: 100n,
      legalName: 'Apex Supplies Ltd',
      tradingName: null,
      taxId: null,
      vatNumber: null,
      tradeLicenseNumber: null,
      email: null,
      phone: null,
      isTaxExempt: false,
      verificationStatus: 'pending',
      rejectionReason: null,
      verifiedByUserId: null,
      verifiedAt: null,
      createdByUserId: 1n,
      createdAt: now,
      updatedAt: now,
    };
    const prisma = {
      company: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue(companyRecord),
      },
    } as unknown as PrismaService;

    const service = new CompaniesService(prisma);

    const ownerView = await service.getCompany('100', buyerUser);
    expect(ownerView.id).toBe('100');

    const adminView = await service.getCompany('100', adminUser);
    expect(adminView.id).toBe('100');

    await expect(service.getCompany('100', otherBuyerUser)).rejects.toMatchObject({
      code: ErrorCode.FORBIDDEN,
    });
  });

  it('forbids non-owner (including platform_admin) from updating company profile directly', async () => {
    const now = new Date();
    const prisma = {
      company: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 100n,
          legalName: 'Apex Supplies Ltd',
          tradingName: null,
          taxId: null,
          vatNumber: null,
          tradeLicenseNumber: null,
          email: null,
          phone: null,
          isTaxExempt: false,
          verificationStatus: 'pending',
          rejectionReason: null,
          verifiedByUserId: null,
          verifiedAt: null,
          createdByUserId: 1n,
          createdAt: now,
          updatedAt: now,
        }),
      },
    } as unknown as PrismaService;

    const service = new CompaniesService(prisma);

    await expect(
      service.updateCompany('100', adminUser, { trading_name: 'Admin Override' }),
    ).rejects.toMatchObject({
      code: ErrorCode.FORBIDDEN,
    });
  });

  it('creates company with attached KYB documents in one call and cleans up files on DB failure', async () => {
    const now = new Date();
    const tx = {
      company: {
        findUnique: jest.fn<() => Promise<null>>().mockResolvedValue(null),
        create: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 201n,
          legalName: 'Apex Multipart Ltd',
          tradingName: null,
          taxId: null,
          vatNumber: null,
          tradeLicenseNumber: null,
          email: null,
          phone: null,
          countryCode: 'BD',
          defaultCurrencyCode: 'BDT',
          defaultLocale: null,
          timezone: null,
          isTaxExempt: false,
          taxExemptReference: null,
          taxExemptUntil: null,
          verificationStatus: 'pending',
          rejectionReason: null,
          verifiedByUserId: null,
          verifiedAt: null,
          createdByUserId: 1n,
          createdAt: now,
          updatedAt: now,
        }),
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
      company: {
        findUnique: jest.fn<() => Promise<null>>().mockResolvedValue(null),
      },
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const cleanupStorageKeys = jest.fn<() => Promise<void>>(() => Promise.resolve());
    const persistOwnerCreationDocumentsTx = jest.fn(
      (
        _tx: unknown,
        _ownerType: string,
        companyId: bigint,
        _actorId: bigint,
        _prepared: unknown[],
        writtenKeys: string[],
      ) => {
        writtenKeys.push('documents/company/201/mock.pdf');
        return Promise.resolve([
          {
            id: 501n,
            documentTypeCode: 'company_trade_license',
            sellerId: null,
            companyId,
            userId: null,
            status: 'pending',
            referenceNumber: null,
            fileName: 'co-license.pdf',
            storageKey: 'documents/company/201/mock.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 16n,
            checksumSha256: 'b'.repeat(64),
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
          documentTypeCode: 'company_trade_license',
          validated: {
            fileName: 'co-license.pdf',
            mimeType: 'application/pdf',
            extension: '.pdf',
            sizeBytes: 16,
            checksumSha256: 'b'.repeat(64),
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

    const service = new CompaniesService(prisma, undefined, mockDocsService);

    const created = await service.createCompany(
      '1',
      {
        legal_name: 'Apex Multipart Ltd',
        country_code: 'BD',
        default_currency_code: 'BDT',
      },
      {
        trade_license: [
          {
            originalname: 'co-license.pdf',
            mimetype: 'application/pdf',
            size: 16,
            buffer: Buffer.from('%PDF-1.4\n'),
          },
        ],
      },
    );

    expect(created.id).toBe('201');
    expect(created.documents).toHaveLength(1);

    persistOwnerCreationDocumentsTx.mockImplementationOnce(
      (
        _tx: unknown,
        _ownerType: string,
        _companyId: bigint,
        _actorId: bigint,
        _prepared: unknown[],
        writtenKeys: string[],
      ) => {
        writtenKeys.push('documents/company/201/orphan.pdf');
        return Promise.reject(new Error('DB doc insert error'));
      },
    );

    await expect(
      service.createCompany('1', {
        legal_name: 'Apex Multipart Ltd',
        country_code: 'BD',
        default_currency_code: 'BDT',
      }),
    ).rejects.toThrow('DB doc insert error');
    expect(cleanupStorageKeys).toHaveBeenCalledWith(['documents/company/201/orphan.pdf']);
  });
});

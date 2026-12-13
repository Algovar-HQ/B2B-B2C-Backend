import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type PrismaService } from '../../database/prisma.service';
import { type AuditLogService } from '../audit/audit-log.service';
import { AdminVerificationsService } from './admin-verifications.service';

describe('AdminVerificationsService', () => {
  let service: AdminVerificationsService;
  let prismaMock: {
    company: { count: jest.Mock; findMany: jest.Mock };
    seller: { count: jest.Mock; findMany: jest.Mock };
    taxRegistration: {
      count: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let auditLogMock: { record: jest.Mock };

  beforeEach(() => {
    prismaMock = {
      company: {
        count: jest.fn(() => Promise.resolve(0)),
        findMany: jest.fn(() => Promise.resolve([])),
      },
      seller: {
        count: jest.fn(() => Promise.resolve(0)),
        findMany: jest.fn(() => Promise.resolve([])),
      },
      taxRegistration: {
        count: jest.fn(() => Promise.resolve(0)),
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        update: jest.fn(),
      },
      $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prismaMock)),
    };
    auditLogMock = { record: jest.fn(() => Promise.resolve()) };
    service = new AdminVerificationsService(
      prismaMock as unknown as PrismaService,
      auditLogMock as unknown as AuditLogService,
    );
  });

  it('lists paginated companies with verification queue metadata', async () => {
    const now = new Date('2026-12-13T00:00:00.000Z');
    prismaMock.company.count.mockResolvedValue(1 as never);
    prismaMock.company.findMany.mockResolvedValue([
      {
        id: 10n,
        legalName: 'Acme Corp',
        tradingName: 'Acme',
        tradeLicenseNumber: 'REG-1',
        taxId: 'TAX-1',
        vatNumber: null,
        email: 'acme@example.com',
        phone: '+15550001',
        countryCode: 'US',
        defaultCurrencyCode: 'USD',
        isTaxExempt: false,
        verificationStatus: 'pending',
        rejectionReason: null,
        verifiedAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: { id: 5n, fullName: 'Jane Buyer', email: 'jane@acme.com' },
        _count: { documents: 2, taxRegistrations: 1 },
      },
    ] as never);

    const res = await service.listCompanies({
      verification_status: 'pending',
      page: 1,
      page_size: 20,
    });

    expect(res.total).toBe(1);
    expect(res.items[0]).toMatchObject({
      id: '10',
      legal_name: 'Acme Corp',
      verification_status: 'pending',
      documents_count: 2,
      tax_registrations_count: 1,
    });
  });

  it('lists paginated sellers for KYC queue', async () => {
    const now = new Date('2026-12-13T00:00:00.000Z');
    prismaMock.seller.count.mockResolvedValue(1 as never);
    prismaMock.seller.findMany.mockResolvedValue([
      {
        id: 7n,
        storeName: 'Global Goods',
        storeSlug: 'global-goods',
        legalName: 'Global Goods LLC',
        taxId: 'US-99',
        vatNumber: null,
        tradeLicenseNumber: 'TL-100',
        email: 'seller@global.com',
        phone: null,
        countryCode: 'US',
        defaultCurrencyCode: 'USD',
        payoutHold: false,
        verificationStatus: 'pending',
        rejectionReason: null,
        approvedAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: { id: 8n, fullName: 'Sam Seller', email: 'sam@global.com' },
        _count: { documents: 3, verifications: 1, taxRegistrations: 1 },
      },
    ] as never);

    const res = await service.listSellers({
      verification_status: 'pending',
      page: 1,
      page_size: 20,
    });

    expect(res.total).toBe(1);
    expect(res.items[0]).toMatchObject({
      id: '7',
      store_name: 'Global Goods',
      verifications_count: 1,
    });
  });

  it('verifies and rejects a tax registration and records audit log', async () => {
    const now = new Date('2026-12-13T00:00:00.000Z');
    prismaMock.taxRegistration.findUnique.mockResolvedValue({
      id: 4n,
      companyId: null,
      sellerId: 7n,
      status: 'pending',
      rejectionReason: null,
    } as never);
    prismaMock.taxRegistration.update.mockResolvedValue({
      id: 4n,
      companyId: null,
      sellerId: 7n,
      countryCode: 'BD',
      taxType: 'VAT',
      taxId: 'BD-VAT-100200',
      isPrimary: true,
      status: 'verified',
      rejectionReason: null,
      verifiedAt: now,
      expiresOn: null,
      createdAt: now,
      updatedAt: now,
      country: { name: 'Bangladesh' },
      company: null,
      seller: { storeName: 'Demo Wholesale Store', legalName: 'Demo Wholesale Trading Ltd.' },
    } as never);

    const verified = await service.verifyTaxRegistration('4', '1', { status: 'verified' });
    expect(verified.status).toBe('verified');
    expect(verified.owner_type).toBe('seller');
    expect(auditLogMock.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ADMIN_TAX_REGISTRATION_VERIFIED',
        entityType: 'tax_registration',
        entityId: '4',
      }),
    );
  });

  it('throws 404 when verifying an unknown tax registration', async () => {
    await expect(
      service.verifyTaxRegistration('999', '1', { status: 'verified' }),
    ).rejects.toMatchObject({ status: HttpStatus.NOT_FOUND });
  });
});

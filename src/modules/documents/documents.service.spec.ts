import { jest } from '@jest/globals';
import { Readable } from 'node:stream';
import { type AppConfigService } from '../../common/config/app-config.service';
import { ErrorCode } from '../../common/errors/error-codes';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { type PrismaService } from '../../database/prisma.service';
import { type AuditLogService } from '../audit/audit-log.service';
import { DocumentsService } from './documents.service';
import { type StorageService } from './storage/storage.interface';

describe('DocumentsService', () => {
  const sellerOwnerActor: AuthenticatedUser = {
    id: '10',
    email: 'owner@store.com',
    fullName: 'Store Owner',
    sessionId: 'sess-1',
    roles: ['seller', 'seller_owner'],
    permissions: ['seller:read', 'seller:write'],
  };

  const sellerStaffActor: AuthenticatedUser = {
    ...sellerOwnerActor,
    id: '11',
    roles: ['seller_staff'],
    permissions: ['seller:read', 'seller_orders:write'],
  };

  const adminActor: AuthenticatedUser = {
    ...sellerOwnerActor,
    id: '1',
    roles: ['platform_admin'],
    permissions: ['seller:read', 'seller:write', 'company:read', 'company:write'],
  };

  function createHarness() {
    const storedObjects = new Map<string, Buffer>();
    const createdDocs: Array<Record<string, unknown>> = [];

    const userFindUnique = jest.fn<() => Promise<unknown>>(() =>
      Promise.resolve({
        id: 10n,
        isActive: true,
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: null,
        countryCode: 'BD',
      }),
    );

    const documentTypeFindUnique = jest.fn<() => Promise<unknown>>(() =>
      Promise.resolve({
        code: 'seller_trade_license',
        name: 'Trade License',
        appliesTo: 'seller',
        countryCode: null,
        isRequired: true,
        hasExpiry: true,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    const sellerFindUnique = jest.fn<() => Promise<unknown>>(() =>
      Promise.resolve({ id: 5n, countryCode: 'BD' }),
    );

    const sellerMemberFindUnique = jest.fn<() => Promise<unknown>>(() =>
      Promise.resolve({
        sellerId: 5n,
        userId: 10n,
        status: 'active',
        role: { code: 'seller_owner' },
      }),
    );

    const companyFindUnique = jest.fn<() => Promise<unknown>>(() => Promise.resolve(null));

    const documentFindUnique = jest.fn<() => Promise<unknown>>(() => Promise.resolve(null));
    const documentCreate = jest.fn<
      (args: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>
    >(({ data }) => {
      const now = new Date();
      const row = {
        id: BigInt(createdDocs.length + 1),
        ...data,
        reviewedByUserId: null,
        reviewedAt: null,
        reviewNote: null,
        createdAt: now,
        updatedAt: now,
      };
      createdDocs.push(row);
      return Promise.resolve(row);
    });

    const documentUpdate = jest.fn<
      (args: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>
    >(({ data }) => {
      const existing = createdDocs[0];
      Object.assign(existing, data, { updatedAt: new Date() });
      return Promise.resolve(existing);
    });

    const prisma = {
      user: { findUnique: userFindUnique },
      documentType: {
        findUnique: documentTypeFindUnique,
        findMany: jest.fn(() => Promise.resolve([])),
      },
      seller: { findUnique: sellerFindUnique },
      sellerMember: { findUnique: sellerMemberFindUnique },
      company: { findUnique: companyFindUnique },
      document: {
        findUnique: documentFindUnique,
        create: documentCreate,
        update: documentUpdate,
        findMany: jest.fn(() => Promise.resolve(createdDocs)),
        count: jest.fn(() => Promise.resolve(createdDocs.length)),
      },
    } as unknown as PrismaService;

    const storage: StorageService = {
      putObject: jest.fn((key: string, data: Buffer) => {
        storedObjects.set(key, data);
        return Promise.resolve();
      }),
      getObjectStream: jest.fn((key: string) =>
        Promise.resolve(Readable.from(storedObjects.get(key) ?? Buffer.alloc(0))),
      ),
      deleteObject: jest.fn((key: string) => {
        storedObjects.delete(key);
        return Promise.resolve();
      }),
    };

    const config = {
      apiPrefix: 'api/v1',
      documentMaxFileBytes: 10 * 1024 * 1024,
    } as AppConfigService;

    const auditLog = {
      record: jest.fn<() => Promise<void>>(() => Promise.resolve()),
    } as unknown as AuditLogService;

    const service = new DocumentsService(prisma, storage, config, auditLog);

    return {
      service,
      storedObjects,
      createdDocs,
      documentTypeFindUnique,
      sellerMemberFindUnique,
      documentCreate,
      documentFindUnique,
      auditLog,
      storage,
    };
  }

  it('uploads a valid seller PDF, stores checksum & download_path, and records audit log', async () => {
    const h = createHarness();
    const res = await h.service.uploadDocument(
      sellerOwnerActor,
      {
        originalname: 'license.pdf',
        mimetype: 'application/pdf',
        size: 16,
        buffer: Buffer.from('%PDF-1.4\ncontent'),
      },
      {
        document_type_code: 'seller_trade_license',
        seller_id: '5',
        reference_number: 'TRAD-123',
        issued_on: '2026-01-01',
        expires_on: '2027-01-01',
      },
    );

    expect(res.status).toBe('pending');
    expect(res.seller_id).toBe('5');
    expect(res.download_path).toBe('/api/v1/documents/1/download');
    expect(res.checksum_sha256).toHaveLength(64);
    expect(h.storedObjects.size).toBe(1);
    expect(h.auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'DOCUMENT_UPLOADED' }),
    );
  });

  it('cleans up stored file from private storage if DB insert fails', async () => {
    const h = createHarness();
    h.documentCreate.mockRejectedValueOnce(new Error('DB write error'));

    await expect(
      h.service.uploadDocument(
        sellerOwnerActor,
        {
          originalname: 'license.pdf',
          mimetype: 'application/pdf',
          size: 16,
          buffer: Buffer.from('%PDF-1.4\ncontent'),
        },
        {
          document_type_code: 'seller_trade_license',
          seller_id: '5',
        },
      ),
    ).rejects.toThrow('DB write error');

    expect(h.storage.deleteObject).toHaveBeenCalledTimes(1);
    expect(h.storedObjects.size).toBe(0);
  });

  it('forbids warehouse seller_staff from uploading seller KYC documents', async () => {
    const h = createHarness();
    h.sellerMemberFindUnique.mockResolvedValueOnce({
      sellerId: 5n,
      userId: 11n,
      status: 'active',
      role: { code: 'seller_staff' },
    });

    await expect(
      h.service.uploadDocument(
        sellerStaffActor,
        {
          originalname: 'license.pdf',
          mimetype: 'application/pdf',
          size: 16,
          buffer: Buffer.from('%PDF-1.4\ncontent'),
        },
        {
          document_type_code: 'seller_trade_license',
          seller_id: '5',
        },
      ),
    ).rejects.toMatchObject({ code: ErrorCode.FORBIDDEN });

    expect(h.storedObjects.size).toBe(0);
  });

  it('rejects country-incompatible or scope-incompatible document types', async () => {
    const h = createHarness();
    h.documentTypeFindUnique.mockResolvedValueOnce({
      code: 'us_ein',
      name: 'US EIN',
      appliesTo: 'seller',
      countryCode: 'US',
      isRequired: true,
      hasExpiry: false,
      isActive: true,
    });

    await expect(
      h.service.uploadDocument(
        sellerOwnerActor,
        {
          originalname: 'ein.pdf',
          mimetype: 'application/pdf',
          size: 16,
          buffer: Buffer.from('%PDF-1.4\ncontent'),
        },
        {
          document_type_code: 'us_ein',
          seller_id: '5',
        },
      ),
    ).rejects.toMatchObject({ code: ErrorCode.BAD_REQUEST });
  });

  it('requires owner filter for non-admins listing documents and allows admin review', async () => {
    const h = createHarness();
    await h.service.uploadDocument(
      sellerOwnerActor,
      {
        originalname: 'license.pdf',
        mimetype: 'application/pdf',
        size: 16,
        buffer: Buffer.from('%PDF-1.4\ncontent'),
      },
      {
        document_type_code: 'seller_trade_license',
        seller_id: '5',
      },
    );

    await expect(
      h.service.listDocuments(sellerOwnerActor, { page: 1, limit: 20 }),
    ).rejects.toMatchObject({ code: ErrorCode.BAD_REQUEST });

    const adminList = await h.service.listDocuments(adminActor, {
      status: 'pending',
      page: 1,
      limit: 20,
    });
    expect(adminList.items).toHaveLength(1);

    h.documentFindUnique.mockResolvedValueOnce(h.createdDocs[0]);
    const reviewed = await h.service.reviewDocument('1', adminActor.id, {
      decision: 'approved',
      review_note: 'Valid license',
    });
    expect(reviewed.status).toBe('approved');
    expect(reviewed.review_note).toBe('Valid license');
  });
});

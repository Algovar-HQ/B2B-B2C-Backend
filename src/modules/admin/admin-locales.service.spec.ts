import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type PrismaService } from '../../database/prisma.service';
import { type AuditLogService } from '../audit/audit-log.service';
import { AdminLocalesService } from './admin-locales.service';

describe('AdminLocalesService', () => {
  let service: AdminLocalesService;
  let prismaMock: {
    locale: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      delete: jest.Mock;
    };
    user: { count: jest.Mock };
    country: { count: jest.Mock };
    company: { count: jest.Mock };
    seller: { count: jest.Mock };
    translation: { count: jest.Mock };
    notificationTemplate: { count: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditLogMock: { record: jest.Mock };

  beforeEach(() => {
    prismaMock = {
      locale: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
        delete: jest.fn(),
      },
      user: { count: jest.fn(() => Promise.resolve(0)) },
      country: { count: jest.fn(() => Promise.resolve(0)) },
      company: { count: jest.fn(() => Promise.resolve(0)) },
      seller: { count: jest.fn(() => Promise.resolve(0)) },
      translation: { count: jest.fn(() => Promise.resolve(0)) },
      notificationTemplate: { count: jest.fn(() => Promise.resolve(0)) },
      $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prismaMock)),
    };
    auditLogMock = {
      record: jest.fn(() => Promise.resolve()),
    };
    service = new AdminLocalesService(
      prismaMock as unknown as PrismaService,
      auditLogMock as unknown as AuditLogService,
    );
  });

  it('creates a new default locale and clears previous default atomically', async () => {
    const now = new Date('2026-12-12T23:30:00.000Z');
    prismaMock.locale.create.mockResolvedValue({
      code: 'fr',
      name: 'French',
      isActive: true,
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    } as never);

    const created = await service.createLocale('1', {
      code: 'fr',
      name: 'French',
      is_active: true,
      is_default: true,
    });

    expect(prismaMock.locale.updateMany).toHaveBeenCalledWith({
      where: { isDefault: true },
      data: { isDefault: false },
    });
    expect(created.is_default).toBe(true);
    expect(created.is_active).toBe(true);
  });

  it('prevents deactivating or deleting the default language', async () => {
    prismaMock.locale.findUnique.mockResolvedValue({
      code: 'en',
      name: 'English',
      isActive: true,
      isDefault: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);

    await expect(service.updateLocale('en', '1', { is_active: false })).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
    });

    await expect(service.deleteLocale('en', '1')).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
    });
  });

  it('prevents deleting a language that is still referenced', async () => {
    prismaMock.locale.findUnique.mockResolvedValue({
      code: 'bn',
      name: 'Bengali',
      isActive: true,
      isDefault: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);
    prismaMock.user.count.mockResolvedValue(2 as never);

    await expect(service.deleteLocale('bn', '1')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });
  });

  it('switches default language atomically on updateLocale', async () => {
    const now = new Date('2026-12-12T23:45:00.000Z');
    prismaMock.locale.findUnique.mockResolvedValue({
      code: 'bn',
      name: 'Bengali',
      isActive: true,
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    } as never);
    prismaMock.locale.update.mockResolvedValue({
      code: 'bn',
      name: 'Bengali',
      isActive: true,
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    } as never);

    const updated = await service.updateLocale('bn', '1', { is_default: true });

    expect(prismaMock.locale.updateMany).toHaveBeenCalledWith({
      where: { isDefault: true },
      data: { isDefault: false },
    });
    expect(updated.is_default).toBe(true);
    expect(updated.is_active).toBe(true);
  });
});

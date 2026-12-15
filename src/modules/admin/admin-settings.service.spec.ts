import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type PrismaService } from '../../database/prisma.service';
import { type AuditLogService } from '../audit/audit-log.service';
import { AdminSettingsService } from './admin-settings.service';
import { PLATFORM_SETTING_KEYS } from './dto/admin-settings.dto';

describe('AdminSettingsService', () => {
  let service: AdminSettingsService;
  let prismaMock: {
    platformSetting: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      upsert: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let auditLogMock: { record: jest.Mock };

  beforeEach(() => {
    prismaMock = {
      platformSetting: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        upsert: jest.fn(),
      },
      $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prismaMock)),
    };
    auditLogMock = {
      record: jest.fn(() => Promise.resolve()),
    };

    service = new AdminSettingsService(
      prismaMock as unknown as PrismaService,
      auditLogMock as unknown as AuditLogService,
    );
  });

  it('lists all 6 setting groups with default fallbacks when DB is empty', async () => {
    const list = await service.listSettings();
    expect(list.map((s) => s.key)).toEqual([...PLATFORM_SETTING_KEYS]);
    expect(list[0].value).toHaveProperty('platform_name');
  });

  it('upserts a validated setting and records old/new audit log', async () => {
    const now = new Date('2026-12-12T23:00:00.000Z');
    prismaMock.platformSetting.findUnique.mockResolvedValue({
      key: 'system.maintenance',
      value: { maintenance_mode: false, maintenance_message: 'Old message' },
      description: 'Maintenance',
      updatedByUserId: 1n,
      updatedAt: now,
    } as never);
    prismaMock.platformSetting.upsert.mockResolvedValue({
      key: 'system.maintenance',
      value: { maintenance_mode: true, maintenance_message: 'Upgrading DB' },
      description: 'Maintenance',
      updatedByUserId: 1n,
      updatedAt: now,
    } as never);

    const updated = await service.upsertSetting('system.maintenance', '1', {
      value: { maintenance_mode: true, maintenance_message: 'Upgrading DB' },
    });

    expect(updated.value).toEqual({
      maintenance_mode: true,
      maintenance_message: 'Upgrading DB',
    });
    expect(auditLogMock.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ADMIN_SETTING_UPDATED',
        entityType: 'platform_setting',
        entityId: 'system.maintenance',
        oldValues: { maintenance_mode: false, maintenance_message: 'Old message' },
        newValues: { maintenance_mode: true, maintenance_message: 'Upgrading DB' },
      }),
    );
  });

  it('rejects invalid setting values with 400 BAD_REQUEST', async () => {
    let caught: unknown;
    try {
      await service.upsertSetting('site.localization', '1', {
        value: {
          default_base_currency: 'INVALID',
          default_locale: 'en',
          supported_countries_policy: 'all',
          supported_country_codes: [],
        },
      });
    } catch (error) {
      caught = error;
    }

    expect((caught as { getStatus: () => number }).getStatus()).toBe(HttpStatus.BAD_REQUEST);
  });

  it('throws 404 for unknown setting keys', async () => {
    let caught: unknown;
    try {
      await service.getSetting('unknown.key');
    } catch (error) {
      caught = error;
    }

    expect((caught as { getStatus: () => number }).getStatus()).toBe(HttpStatus.NOT_FOUND);
  });
});

import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type PrismaService } from '../../database/prisma.service';
import { type AuditLogService } from '../audit/audit-log.service';
import { AdminCommunicationsService } from './admin-communications.service';

describe('AdminCommunicationsService', () => {
  let service: AdminCommunicationsService;
  let prismaMock: {
    locale: { findUnique: jest.Mock };
    translation: {
      count: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      upsert: jest.Mock;
      delete: jest.Mock;
    };
    notificationTemplate: {
      count: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let auditLogMock: { record: jest.Mock };
  let emailServiceMock: { sendMail: jest.Mock };

  beforeEach(() => {
    prismaMock = {
      locale: { findUnique: jest.fn(() => Promise.resolve(null)) },
      translation: {
        count: jest.fn(() => Promise.resolve(0)),
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        upsert: jest.fn(),
        delete: jest.fn(() => Promise.resolve({})),
      },
      notificationTemplate: {
        count: jest.fn(() => Promise.resolve(0)),
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(() => Promise.resolve({})),
      },
      $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prismaMock)),
    };
    auditLogMock = { record: jest.fn(() => Promise.resolve()) };
    emailServiceMock = { sendMail: jest.fn(() => Promise.resolve()) };
    service = new AdminCommunicationsService(
      prismaMock as unknown as PrismaService,
      auditLogMock as unknown as AuditLogService,
      emailServiceMock as unknown as never,
    );
  });

  it('rejects upserting translation for an unknown locale', async () => {
    prismaMock.locale.findUnique.mockResolvedValueOnce(null as never);
    await expect(
      service.upsertTranslation('1', {
        entity_type: 'category',
        entity_id: '1',
        locale: 'xx',
        field: 'name',
        value: 'Test',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
  });

  it('upserts and deletes an entity translation', async () => {
    const now = new Date('2026-12-13T00:00:00.000Z');
    prismaMock.locale.findUnique.mockResolvedValueOnce({ code: 'bn', name: 'Bengali' } as never);
    prismaMock.translation.upsert.mockResolvedValueOnce({
      id: 5n,
      entityType: 'category',
      entityId: 1n,
      locale: 'bn',
      field: 'name',
      value: 'ইলেকট্রনিক্স',
      createdAt: now,
      updatedAt: now,
      localeRef: { name: 'Bengali' },
    } as never);

    const saved = await service.upsertTranslation('1', {
      entity_type: 'category',
      entity_id: '1',
      locale: 'bn',
      field: 'name',
      value: 'ইলেকট্রনিক্স',
    });
    expect(saved.id).toBe('5');
    expect(saved.locale_name).toBe('Bengali');
    expect(auditLogMock.record).toHaveBeenCalled();

    prismaMock.translation.findUnique.mockResolvedValueOnce({
      id: 5n,
      entityType: 'category',
      entityId: 1n,
      locale: 'bn',
      field: 'name',
    } as never);
    const delRes = await service.deleteTranslation('5', '1');
    expect(delRes.message).toBe('Translation deleted successfully');
  });

  it('renders notification template preview, detects missing variables, and sends test email', async () => {
    prismaMock.notificationTemplate.findUnique.mockResolvedValueOnce({
      id: 1n,
      code: 'otp_verification',
      channel: 'email',
      locale: 'en',
      subject: 'Code: {{otp}}',
      body: 'Hi {{name}}, code {{otp}} expires in {{minutes}}m.',
      isActive: true,
    } as never);

    const preview = await service.previewNotificationTemplate('1', {
      variables: { name: 'Alex', otp: '123456' },
      test_email: 'qa@example.com',
    });

    expect(preview.subject).toBe('Code: 123456');
    expect(preview.body).toBe('Hi Alex, code 123456 expires in {{minutes}}m.');
    expect(preview.missing_variables).toEqual(['minutes']);
    expect(preview.test_email_sent).toBe(true);
    expect(emailServiceMock.sendMail).toHaveBeenCalledWith({
      to: 'qa@example.com',
      subject: 'Code: 123456',
      html: 'Hi Alex, code 123456 expires in {{minutes}}m.',
      text: 'Hi Alex, code 123456 expires in {{minutes}}m.',
    });
  });
});

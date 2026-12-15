import { jest } from '@jest/globals';
import { AdminCatalogService } from './admin-catalog.service';

describe('AdminCatalogService (Moderation)', () => {
  const now = new Date('2026-12-13T00:00:00.000Z');

  function makeService() {
    const prismaMock = {
      listing: {
        count: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      productQuestion: {
        count: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      review: {
        count: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
    };

    const auditLog = { record: jest.fn(() => Promise.resolve()) };
    const service = new AdminCatalogService(prismaMock as never, auditLog as never);
    return { service, prismaMock, auditLog };
  }

  it('moderates listing status and records audit log', async () => {
    const { service, prismaMock, auditLog } = makeService();
    prismaMock.listing.findUnique.mockResolvedValue({ id: 5n, status: 'pending' } as never);
    prismaMock.listing.update.mockResolvedValue({
      id: 5n,
      sellerId: 7n,
      productId: 10n,
      sellsB2c: true,
      sellsB2b: true,
      visibility: 'public',
      status: 'approved',
      sellerNote: null,
      originCountry: 'DE',
      warrantyMonths: 12,
      dispatchDays: 2,
      reviewedByUserId: 1n,
      reviewedAt: now,
      reviewNote: 'Verified listing',
      createdAt: now,
      updatedAt: now,
      seller: { storeName: 'Acme Industrial' },
      product: { name: 'Servo Motor', slug: 'servo-motor' },
    } as never);

    const res = await service.reviewListing('5', '1', {
      decision: 'approved',
      review_note: 'Verified listing',
    });

    expect(res.status).toBe('approved');
    expect(auditLog.record).toHaveBeenCalledTimes(1);
  });

  it('moderates product question status and answer', async () => {
    const { service, prismaMock, auditLog } = makeService();
    prismaMock.productQuestion.findUnique.mockResolvedValue({
      id: 30n,
      status: 'pending',
      answer: null,
    } as never);
    prismaMock.productQuestion.update.mockResolvedValue({
      id: 30n,
      listingId: 20n,
      userId: 2n,
      question: 'Does this support 220V?',
      answer: 'Yes, 220V AC.',
      answeredByUserId: 1n,
      answeredAt: now,
      status: 'published',
      createdAt: now,
      updatedAt: now,
      user: { fullName: 'Buyer One' },
      listing: {
        productId: 10n,
        product: { name: 'Servo Motor' },
        seller: { storeName: 'Acme Industrial' },
      },
    } as never);

    const res = await service.moderateQuestion('30', '1', {
      status: 'published',
      answer: 'Yes, 220V AC.',
    });

    expect(res.status).toBe('published');
    expect(res.answer).toBe('Yes, 220V AC.');
    expect(auditLog.record).toHaveBeenCalledTimes(1);
  });
});

import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type PrismaService } from '../../database/prisma.service';
import { TaxonomyService } from './taxonomy.service';

describe('TaxonomyService', () => {
  it('builds a nested category tree and supports flat output', async () => {
    const now = new Date();
    const rows = [
      {
        id: 1n,
        parentId: null,
        name: 'Safety & PPE',
        slug: 'safety-ppe',
        sortOrder: 0,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 2n,
        parentId: 1n,
        name: 'Helmets',
        slug: 'helmets',
        sortOrder: 0,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const prisma = {
      category: {
        findMany: jest.fn<() => Promise<unknown[]>>().mockResolvedValue(rows),
      },
    } as unknown as PrismaService;

    const service = new TaxonomyService(prisma);
    const tree = await service.listCategories({ format: 'tree', include_inactive: undefined });
    expect(tree).toHaveLength(1);
    expect(tree[0].slug).toBe('safety-ppe');
    expect(tree[0].children).toHaveLength(1);
    expect(tree[0].children?.[0].slug).toBe('helmets');

    const flat = await service.listCategories({ format: 'flat', include_inactive: undefined });
    expect(flat).toHaveLength(2);
    expect(flat[0].children).toBeUndefined();
  });

  it('throws NOT_FOUND when category slug is missing or inactive', async () => {
    const prisma = {
      category: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 1n,
          parentId: null,
          name: 'Hidden Category',
          slug: 'hidden-category',
          sortOrder: 0,
          isActive: false,
          children: [],
          categoryAttributes: [],
        }),
      },
    } as unknown as PrismaService;

    const service = new TaxonomyService(prisma);
    try {
      await service.getCategoryBySlug('hidden-category');
      fail('Expected NOT_FOUND');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.NOT_FOUND);
      expect((error as AppException).code).toBe(ErrorCode.NOT_FOUND);
    }
  });
});

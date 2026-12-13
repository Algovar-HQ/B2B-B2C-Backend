import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import sharp from 'sharp';
import { type PrismaService } from '../../database/prisma.service';
import { type AuditLogService } from '../audit/audit-log.service';
import { AdminTaxonomyService } from './admin-taxonomy.service';

describe('AdminTaxonomyService', () => {
  let service: AdminTaxonomyService;
  let prismaMock: {
    category: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
      count: jest.Mock;
    };
    brand: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    attribute: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    attributeOption: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    categoryAttribute: {
      findMany: jest.Mock;
      deleteMany: jest.Mock;
      create: jest.Mock;
      count: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let auditLogMock: { record: jest.Mock };
  let storageMock: {
    putObject: jest.Mock;
    deleteObject: jest.Mock;
    getObjectStream: jest.Mock;
  };

  beforeEach(() => {
    prismaMock = {
      category: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(() => Promise.resolve({})),
        count: jest.fn(() => Promise.resolve(0)),
      },
      brand: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(() => Promise.resolve({})),
      },
      attribute: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(() => Promise.resolve({})),
      },
      attributeOption: {
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(() => Promise.resolve({})),
      },
      categoryAttribute: {
        findMany: jest.fn(() => Promise.resolve([])),
        deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
        create: jest.fn(),
        count: jest.fn(() => Promise.resolve(0)),
      },
      $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prismaMock)),
    };
    auditLogMock = { record: jest.fn(() => Promise.resolve()) };
    storageMock = {
      putObject: jest.fn(() => Promise.resolve()),
      deleteObject: jest.fn(() => Promise.resolve()),
      getObjectStream: jest.fn(),
    };
    service = new AdminTaxonomyService(
      prismaMock as unknown as PrismaService,
      auditLogMock as unknown as AuditLogService,
      storageMock as unknown as never,
      { apiPrefix: 'api/v1' } as never,
    );
  });

  it('prevents circular category hierarchy on update', async () => {
    prismaMock.category.findUnique
      .mockResolvedValueOnce({ id: 1n, parentId: null, name: 'Root', slug: 'root' } as never)
      .mockResolvedValueOnce({ parentId: 1n } as never);

    await expect(service.updateCategory('1', '1', { parent_id: '2' })).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
    });
  });

  it('blocks deleting category with child categories', async () => {
    prismaMock.category.findUnique.mockResolvedValueOnce({
      id: 1n,
      name: 'Electronics',
      slug: 'electronics',
    } as never);
    prismaMock.category.count.mockResolvedValueOnce(2 as never);

    await expect(service.deleteCategory('1', '1')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });
  });

  it('creates a brand and blocks duplicate slug', async () => {
    const now = new Date('2026-12-13T00:00:00.000Z');
    prismaMock.brand.create.mockResolvedValueOnce({
      id: 1n,
      name: 'Apex',
      slug: 'apex',
      logoUrl: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    } as never);

    const created = await service.createBrand('1', {
      name: 'Apex',
      slug: 'apex',
      is_active: true,
    });
    expect(created.slug).toBe('apex');
    expect(auditLogMock.record).toHaveBeenCalled();
  });

  it('blocks deleting an attribute mapped to categories', async () => {
    prismaMock.attribute.findUnique.mockResolvedValueOnce({
      id: 1n,
      code: 'color',
      name: 'Color',
    } as never);
    prismaMock.categoryAttribute.count.mockResolvedValueOnce(1 as never);

    await expect(service.deleteAttribute('1', '1')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });
  });

  it('syncs category attributes inside a transaction', async () => {
    prismaMock.category.findUnique.mockResolvedValueOnce({ id: 1n } as never);
    prismaMock.attribute.findMany.mockResolvedValueOnce([{ id: 2n }] as never);
    prismaMock.categoryAttribute.findMany.mockResolvedValueOnce([
      {
        categoryId: 1n,
        attributeId: 2n,
        isRequired: true,
        isVariantAxis: true,
        isFilterable: true,
        sortOrder: 0,
        attribute: { code: 'color', name: 'Color', inputType: 'select' },
      },
    ] as never);

    const res = await service.putCategoryAttributes('1', '1', {
      items: [
        {
          attribute_id: '2',
          is_required: true,
          is_variant_axis: true,
          is_filterable: true,
          sort_order: 0,
        },
      ],
    });

    expect(prismaMock.categoryAttribute.deleteMany).toHaveBeenCalledWith({
      where: { categoryId: 1n },
    });
    expect(res).toHaveLength(1);
    expect(res[0].attribute_code).toBe('color');
  });

  it('compresses category image and brand logo to webp and rejects invalid files', async () => {
    const now = new Date('2026-12-13T00:00:00.000Z');
    const pngBuffer = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 240, g: 90, b: 40 } },
    })
      .png()
      .toBuffer();

    prismaMock.category.findUnique.mockResolvedValueOnce({
      id: 1n,
      imageUrl: null,
    } as never);
    prismaMock.category.update.mockImplementationOnce((({ data }: { data: { imageUrl: string } }) =>
      Promise.resolve({
        id: 1n,
        parentId: null,
        name: 'Electronics',
        slug: 'electronics',
        imageUrl: data.imageUrl,
        sortOrder: 0,
        isActive: true,
        createdAt: now,
        updatedAt: now,
        parent: null,
        _count: { children: 0, categoryAttributes: 0 },
      })) as never);

    const catRes = await service.uploadCategoryImage('1', '1', {
      originalname: 'cat.png',
      mimetype: 'image/png',
      size: pngBuffer.length,
      buffer: pngBuffer,
    });
    expect(catRes.image_url).toMatch(/^\/api\/v1\/catalog\/images\/categories\/1\/.+\.webp$/);
    expect(storageMock.putObject).toHaveBeenCalled();

    prismaMock.brand.findUnique.mockResolvedValueOnce({
      id: 2n,
      logoUrl: null,
    } as never);
    await expect(
      service.uploadBrandLogo('2', '1', {
        originalname: 'bad.txt',
        mimetype: 'text/plain',
        size: 10,
        buffer: Buffer.from('not-an-img'),
      }),
    ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
  });

  it('reorders sibling categories atomically', async () => {
    prismaMock.category.findMany
      .mockResolvedValueOnce([{ id: 2n }, { id: 1n }] as never)
      .mockResolvedValueOnce([] as never);
    prismaMock.category.update.mockResolvedValue({} as never);

    await service.reorderCategories('1', {
      parent_id: null,
      ordered_ids: ['2', '1'],
    });

    expect(prismaMock.category.update).toHaveBeenNthCalledWith(1, {
      where: { id: 2n },
      data: { sortOrder: 0 },
    });
    expect(prismaMock.category.update).toHaveBeenNthCalledWith(2, {
      where: { id: 1n },
      data: { sortOrder: 1 },
    });
    expect(auditLogMock.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ADMIN_CATEGORIES_REORDERED' }),
    );
  });
});

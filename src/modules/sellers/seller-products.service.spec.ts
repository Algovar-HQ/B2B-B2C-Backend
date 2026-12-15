import { jest } from '@jest/globals';
import { type AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { type StorageService } from '../documents/storage/storage.interface';
import { type PrismaService } from '../../database/prisma.service';
import { SellerProductsService } from './seller-products.service';

describe('SellerProductsService', () => {
  const now = new Date('2026-12-13T10:00:00.000Z');

  const mockAsync = <T>(val: T) =>
    jest.fn<(...args: unknown[]) => Promise<T>>().mockResolvedValue(val);

  function createService(overrides?: {
    prisma?: Record<string, unknown>;
    storage?: Record<string, unknown>;
  }) {
    const prisma = {
      seller: {
        findUnique: mockAsync({ id: BigInt(10) }),
      },
      category: {
        findUnique: mockAsync({ id: BigInt(1), isActive: true }),
      },
      brand: {
        findUnique: mockAsync({ id: BigInt(2), isActive: true }),
      },
      taxCategory: {
        findUnique: mockAsync({ id: BigInt(3), isActive: true }),
      },
      country: {
        findMany: mockAsync([{ code: 'CN' }]),
      },
      currency: {
        findMany: mockAsync([{ code: 'USD' }]),
      },
      categoryAttribute: {
        findMany: mockAsync([
          {
            attributeId: BigInt(5),
            isRequired: true,
            attribute: { id: BigInt(5), name: 'Voltage' },
          },
        ]),
      },
      attributeOption: {
        findMany: mockAsync([]),
      },
      productVariant: {
        findFirst: mockAsync(null),
      },
      product: {
        findFirst: jest.fn(),
        findMany: mockAsync([]),
        count: mockAsync(0),
      },
      $transaction: jest.fn(),
      ...(overrides?.prisma ?? {}),
    };

    const storage = {
      putObject: mockAsync(undefined),
      deleteObject: mockAsync(undefined),
      getObjectStream: jest.fn(),
      ...(overrides?.storage ?? {}),
    };

    const config = { apiPrefix: 'api/v1' } as unknown as AppConfigService;
    const service = new SellerProductsService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
      config,
    );

    return { service, prisma, storage };
  }

  function makeProductRow(status: 'pending' | 'approved' | 'rejected') {
    return {
      id: BigInt(100),
      categoryId: BigInt(1),
      brandId: BigInt(2),
      taxCategoryId: BigInt(3),
      name: 'PLC Controller X200',
      slug: 'plc-controller-x200',
      description: 'Industrial controller',
      status,
      submittedBySellerId: BigInt(10),
      reviewedByUserId: null,
      reviewedAt: null,
      reviewNote: status === 'rejected' ? 'Missing HS code' : null,
      createdAt: now,
      updatedAt: now,
      category: { id: BigInt(1), name: 'Industrial' },
      brand: { id: BigInt(2), name: 'Acme' },
      taxCategory: { id: BigInt(3), name: 'Standard VAT' },
      variants: [
        {
          id: BigInt(201),
          productId: BigInt(100),
          name: '24V DC',
          barcode: '8800001',
          weightGrams: 450,
          sortOrder: 0,
          isActive: true,
          hsCode: '8537.10.00',
          countryOfOriginCode: 'CN',
          customsValue: '125.0000',
          customsCurrencyCode: 'USD',
          createdAt: now,
          updatedAt: now,
        },
      ],
      attributeValues: [
        {
          id: BigInt(301),
          attributeId: BigInt(5),
          variantId: null,
          optionId: null,
          valueText: '24V',
          attribute: { id: BigInt(5), name: 'Voltage', code: 'voltage' },
          option: null,
        },
      ],
      media: [],
      _count: { documents: 1 },
    };
  }

  it('creates a pending product submission with variants and customs metadata', async () => {
    const productRow = makeProductRow('pending');
    const tx = {
      product: {
        create: mockAsync({ id: BigInt(100) }),
        findUniqueOrThrow: mockAsync(productRow),
      },
      productVariant: {
        create: mockAsync({ id: BigInt(201) }),
      },
      productAttributeValue: {
        createMany: mockAsync({ count: 1 }),
      },
      productMedia: {
        createMany: mockAsync({ count: 0 }),
      },
    };
    const { service } = createService({
      prisma: {
        $transaction: jest
          .fn<(cb: (client: typeof tx) => unknown) => Promise<unknown>>()
          .mockImplementation((cb) => Promise.resolve(cb(tx))),
      },
    });

    const result = await service.createProduct('10', '99', {
      category_id: '1',
      brand_id: '2',
      tax_category_id: '3',
      name: 'PLC Controller X200',
      description: 'Industrial controller',
      variants: [
        {
          name: '24V DC',
          barcode: '8800001',
          weight_grams: 450,
          sort_order: 0,
          is_active: true,
          hs_code: '8537.10.00',
          country_of_origin_code: 'CN',
          customs_value: '125.0000',
          customs_currency_code: 'USD',
        },
      ],
      attribute_values: [{ attribute_id: '5', value_text: '24V' }],
      media: [],
    });

    expect(result.status).toBe('pending');
    expect(result.slug).toBe('plc-controller-x200');
    expect(result.variants[0].hs_code).toBe('8537.10.00');
    expect(result.documents_count).toBe(1);
    expect(tx.product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'pending',
          submittedBySellerId: BigInt(10),
        }),
      }),
    );
  });

  it('rejects product submission when a required category attribute is missing', async () => {
    const { service } = createService();

    await expect(
      service.createProduct('10', '99', {
        category_id: '1',
        tax_category_id: '3',
        name: 'PLC Controller X200',
        variants: [{ name: 'Standard', sort_order: 0, is_active: true }],
        attribute_values: [],
        media: [],
      }),
    ).rejects.toThrow(AppException);
  });

  it('blocks seller from editing an already approved product', async () => {
    const { service } = createService({
      prisma: {
        product: {
          findFirst: mockAsync({
            ...makeProductRow('approved'),
            variants: [],
          }),
        },
      },
    });

    await expect(
      service.updateProduct('10', '100', '99', { name: 'Updated Name' }),
    ).rejects.toThrow('Approved products cannot be edited directly by the seller');
  });

  it('resets a rejected product back to pending when updated by seller', async () => {
    const updatedRow = makeProductRow('pending');
    const tx = {
      product: {
        update: mockAsync({ id: BigInt(100) }),
        findUniqueOrThrow: mockAsync(updatedRow),
      },
      productVariant: { create: jest.fn(), update: jest.fn(), deleteMany: jest.fn() },
      productAttributeValue: { deleteMany: jest.fn(), createMany: jest.fn() },
      productMedia: { deleteMany: jest.fn(), createMany: jest.fn() },
    };
    const { service } = createService({
      prisma: {
        product: {
          findFirst: mockAsync({
            ...makeProductRow('rejected'),
            variants: [],
          }),
        },
        $transaction: jest
          .fn<(cb: (client: typeof tx) => unknown) => Promise<unknown>>()
          .mockImplementation((cb) => Promise.resolve(cb(tx))),
      },
    });

    const result = await service.updateProduct('10', '100', '99', {
      description: 'Fixed HS code and details',
    });

    expect(result.status).toBe('pending');
    expect(tx.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'pending',
          reviewedByUserId: null,
          reviewedAt: null,
          reviewNote: null,
        }),
      }),
    );
  });

  it('blocks deleting an approved product', async () => {
    const { service } = createService({
      prisma: {
        product: {
          findFirst: mockAsync({
            id: BigInt(100),
            status: 'approved',
            slug: 'plc-controller-x200',
            media: [],
            _count: { listings: 0 },
          }),
        },
      },
    });

    await expect(service.deleteProduct('10', '100', '99')).rejects.toThrow(
      'Approved products cannot be deleted by the seller',
    );
  });

  it('deletes a pending product media item and cleans up its local image file', async () => {
    const deleteMediaMock = mockAsync({ id: BigInt(50) });
    const { service, storage } = createService({
      prisma: {
        product: {
          findFirst: mockAsync({ id: BigInt(100), status: 'pending' }),
        },
        productMedia: {
          findFirst: mockAsync({
            id: BigInt(50),
            productId: BigInt(100),
            url: '/api/v1/catalog/products/images/100/123e4567-e89b-12d3-a456-426614174000.webp',
          }),
          delete: deleteMediaMock,
        },
      },
    });

    const result = await service.deleteProductMedia('10', '100', '50', '99');
    expect(result.message).toBe('Product media deleted');
    expect(deleteMediaMock).toHaveBeenCalledWith({ where: { id: BigInt(50) } });
    expect(storage.deleteObject).toHaveBeenCalledWith(
      'catalog/products/100/123e4567-e89b-12d3-a456-426614174000.webp',
    );
  });
});

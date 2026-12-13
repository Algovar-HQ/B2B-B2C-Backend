import { jest } from '@jest/globals';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../../database/prisma.service';
import { SellerListingsService } from './seller-listings.service';

describe('SellerListingsService', () => {
  const now = new Date('2026-12-13T12:00:00.000Z');

  const baseListingRow = {
    id: 10n,
    sellerId: 5n,
    productId: 20n,
    sellsB2c: true,
    sellsB2b: true,
    visibility: 'public',
    status: 'pending',
    originCountry: 'DE',
    warrantyMonths: 12,
    dispatchDays: 2,
    sellerNote: null,
    reviewNote: null,
    reviewedAt: null,
    createdAt: now,
    updatedAt: now,
    product: {
      id: 20n,
      name: 'Industrial PLC Controller',
      slug: 'industrial-plc-controller',
      status: 'approved',
      category: { name: 'Automation' },
      brand: { name: 'Acme' },
      media: [{ url: '/api/v1/catalog/products/images/20/thumb.webp' }],
      variants: [
        { id: 30n, name: '24V', barcode: '1234567890123', weightGrams: 500, isActive: true },
      ],
    },
    variants: [],
  };

  function createService() {
    const prisma = {
      product: { findUnique: jest.fn(), findMany: jest.fn() },
      listing: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      listingVariant: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      productVariant: { findFirst: jest.fn() },
      country: { findUnique: jest.fn(), findMany: jest.fn() },
      currency: { findUnique: jest.fn(), findMany: jest.fn() },
      unit: { findUnique: jest.fn(), findMany: jest.fn() },
    };

    return {
      service: new SellerListingsService(prisma as unknown as PrismaService),
      prisma,
    };
  }

  it('rejects creating a listing for an unapproved product', async () => {
    const { service, prisma } = createService();
    prisma.product.findUnique.mockResolvedValue({ id: 20n, status: 'pending' });
    prisma.listing.findUnique.mockResolvedValue(null);

    await expect(
      service.createListing('5', {
        product_id: '20',
        sells_b2c: true,
        sells_b2b: false,
        visibility: 'public',
        dispatch_days: 1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates a listing for an approved product and rejects duplicates', async () => {
    const { service, prisma } = createService();
    prisma.product.findUnique.mockResolvedValue({ id: 20n, status: 'approved' });
    prisma.listing.findUnique.mockResolvedValueOnce(null);
    prisma.country.findUnique.mockResolvedValue({ code: 'DE', isActive: true });
    prisma.listing.create.mockResolvedValue(baseListingRow);

    const created = await service.createListing('5', {
      product_id: '20',
      sells_b2c: true,
      sells_b2b: true,
      visibility: 'public',
      origin_country: 'DE',
      warranty_months: 12,
      dispatch_days: 2,
    });

    expect(created.id).toBe('10');
    expect(created.status).toBe('pending');
    expect(created.product.thumbnail_url).toBe('/api/v1/catalog/products/images/20/thumb.webp');

    prisma.listing.findUnique.mockResolvedValueOnce({ id: 10n });
    await expect(
      service.createListing('5', {
        product_id: '20',
        sells_b2c: true,
        sells_b2b: false,
        visibility: 'public',
        dispatch_days: 1,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('resets rejected listing to pending on update', async () => {
    const { service, prisma } = createService();
    prisma.listing.findFirst.mockResolvedValue({
      id: 10n,
      sellsB2c: true,
      sellsB2b: false,
      status: 'rejected',
    });
    prisma.listing.update.mockResolvedValue({
      ...baseListingRow,
      status: 'pending',
    });

    await service.updateListing('5', '10', { dispatch_days: 3 });

    expect(prisma.listing.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 10n },
        data: expect.objectContaining({
          dispatchDays: 3,
          status: 'pending',
          reviewNote: null,
          reviewedAt: null,
        }),
      }),
    );
  });

  it('enforces currency minor-unit scale on variant prices', async () => {
    const { service, prisma } = createService();
    prisma.listing.findFirst.mockResolvedValue({ id: 10n, productId: 20n });
    prisma.productVariant.findFirst.mockResolvedValue({ id: 30n, isActive: true });
    prisma.listingVariant.findUnique.mockResolvedValue(null);
    prisma.currency.findUnique.mockResolvedValue({ code: 'JPY', minorUnit: 0, isActive: true });
    prisma.unit.findUnique.mockResolvedValue({ code: 'pcs', allowsFraction: false });

    await expect(
      service.createVariant('5', '10', {
        product_variant_id: '30',
        sku: 'PLC-JPY-1',
        unit_code: 'pcs',
        currency_code: 'JPY',
        retail_price: '1000.5',
        min_order_qty: '1',
        order_increment: '1',
        tax_inclusive: false,
        track_inventory: true,
        is_active: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('enforces unit allowsFraction on MOQ fields', async () => {
    const { service, prisma } = createService();
    prisma.listing.findFirst.mockResolvedValue({ id: 10n, productId: 20n });
    prisma.productVariant.findFirst.mockResolvedValue({ id: 30n, isActive: true });
    prisma.listingVariant.findUnique.mockResolvedValue(null);
    prisma.currency.findUnique.mockResolvedValue({ code: 'USD', minorUnit: 2, isActive: true });
    prisma.unit.findUnique.mockResolvedValue({ code: 'pcs', allowsFraction: false });

    await expect(
      service.createVariant('5', '10', {
        product_variant_id: '30',
        sku: 'PLC-USD-1',
        unit_code: 'pcs',
        currency_code: 'USD',
        retail_price: '99.99',
        min_order_qty: '1.5',
        order_increment: '1',
        tax_inclusive: false,
        track_inventory: true,
        is_active: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates a listing variant formatted by currency minor unit', async () => {
    const { service, prisma } = createService();
    prisma.listing.findFirst.mockResolvedValue({ id: 10n, productId: 20n });
    prisma.productVariant.findFirst.mockResolvedValue({ id: 30n, isActive: true });
    prisma.listingVariant.findUnique.mockResolvedValue(null);
    prisma.currency.findUnique.mockResolvedValue({ code: 'USD', minorUnit: 2, isActive: true });
    prisma.unit.findUnique.mockResolvedValue({ code: 'pcs', allowsFraction: false });
    prisma.listingVariant.create.mockResolvedValue({
      id: 99n,
      listingId: 10n,
      sellerId: 5n,
      productId: 20n,
      productVariantId: 30n,
      sku: 'PLC-24V-USD',
      unitCode: 'pcs',
      currencyCode: 'USD',
      retailPrice: new Prisma.Decimal('199.5'),
      wholesalePrice: new Prisma.Decimal('149'),
      compareAtPrice: new Prisma.Decimal('249.99'),
      minOrderQty: new Prisma.Decimal('1'),
      maxOrderQty: new Prisma.Decimal('500'),
      orderIncrement: new Prisma.Decimal('1'),
      taxInclusive: false,
      trackInventory: true,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      productVariant: { id: 30n, name: '24V', barcode: '1234567890123' },
      unit: { code: 'pcs', allowsFraction: false },
      currency: { code: 'USD', minorUnit: 2 },
    });

    const result = await service.createVariant('5', '10', {
      product_variant_id: '30',
      sku: 'PLC-24V-USD',
      unit_code: 'pcs',
      currency_code: 'USD',
      retail_price: '199.50',
      wholesale_price: '149.00',
      compare_at_price: '249.99',
      min_order_qty: '1',
      max_order_qty: '500',
      order_increment: '1',
      tax_inclusive: false,
      track_inventory: true,
      is_active: true,
    });

    expect(result.id).toBe('99');
    expect(result.retail_price).toBe('199.50');
    expect(result.wholesale_price).toBe('149.00');
    expect(result.compare_at_price).toBe('249.99');
    expect(result.min_order_qty).toBe('1');
  });
});

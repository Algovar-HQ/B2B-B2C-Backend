import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../../database/prisma.service';
import { SellerInventoryService } from './seller-inventory.service';

describe('SellerInventoryService', () => {
  const now = new Date('2026-12-13T12:00:00.000Z');

  function createService() {
    const fn = () => jest.fn<(...args: unknown[]) => Promise<unknown>>();
    const tx = {
      inventoryLevel: { findUnique: fn(), upsert: fn() },
      stockMovement: { create: fn() },
      supplierPurchaseOrder: { findFirst: fn(), update: fn() },
      goodsReceipt: { create: fn(), findUniqueOrThrow: fn() },
      goodsReceiptItem: { create: fn() },
    };
    const prisma = {
      warehouse: { findFirst: fn(), findMany: fn() },
      supplier: { findFirst: fn(), findMany: fn() },
      listingVariant: { findFirst: fn(), findMany: fn() },
      currency: { findUnique: fn(), findMany: fn() },
      seller: { findUnique: fn() },
      inventoryLevel: { findFirst: fn(), findMany: fn(), count: fn(), update: fn() },
      stockMovement: { findMany: fn(), count: fn() },
      exchangeRate: { findFirst: fn() },
      supplierPurchaseOrder: {
        findFirst: fn(),
        findMany: fn(),
        count: fn(),
        create: fn(),
        update: fn(),
      },
      goodsReceipt: { findMany: fn(), count: fn() },
      $transaction: jest.fn(async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    };

    return {
      service: new SellerInventoryService(prisma as unknown as PrismaService),
      prisma,
      tx,
    };
  }

  it('rejects manual adjustment resulting in negative on_hand', async () => {
    const { service, prisma, tx } = createService();
    prisma.warehouse.findFirst.mockResolvedValue({ id: 1n });
    prisma.listingVariant.findFirst.mockResolvedValue({ id: 10n });
    tx.inventoryLevel.findUnique.mockResolvedValue({
      onHand: new Prisma.Decimal('5'),
      reserved: new Prisma.Decimal('0'),
    });

    await expect(
      service.createAdjustment('5', '99', {
        warehouse_id: '1',
        listing_variant_id: '10',
        on_hand_delta: '-10',
        reserved_delta: '0',
        reason: 'Shrinkage',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates manual adjustment and stock movement atomically', async () => {
    const { service, prisma, tx } = createService();
    prisma.warehouse.findFirst.mockResolvedValue({ id: 1n });
    prisma.listingVariant.findFirst.mockResolvedValue({ id: 10n });
    tx.inventoryLevel.findUnique.mockResolvedValue({
      onHand: new Prisma.Decimal('10'),
      reserved: new Prisma.Decimal('2'),
    });
    tx.inventoryLevel.upsert.mockResolvedValue({
      id: 7n,
      sellerId: 5n,
      warehouseId: 1n,
      listingVariantId: 10n,
      onHand: new Prisma.Decimal('15'),
      reserved: new Prisma.Decimal('2'),
      available: new Prisma.Decimal('13'),
      reorderPoint: null,
      updatedAt: now,
      warehouse: { id: 1n, name: 'Main WH', code: 'WH-MAIN' },
      listingVariant: {
        id: 10n,
        sku: 'SKU-1',
        unitCode: 'pcs',
        product: { name: 'PLC' },
        productVariant: { name: '24V' },
      },
    });
    tx.stockMovement.create.mockResolvedValue({
      id: 100n,
      sellerId: 5n,
      warehouseId: 1n,
      listingVariantId: 10n,
      onHandDelta: new Prisma.Decimal('5'),
      reservedDelta: new Prisma.Decimal('0'),
      goodsReceiptItemId: null,
      orderItemId: null,
      reason: 'Cycle count',
      createdAt: now,
      warehouse: { name: 'Main WH' },
      listingVariant: {
        sku: 'SKU-1',
        product: { name: 'PLC' },
        productVariant: { name: '24V' },
      },
      createdBy: { fullName: 'Owner' },
    });

    const result = await service.createAdjustment('5', '99', {
      warehouse_id: '1',
      listing_variant_id: '10',
      on_hand_delta: '5',
      reserved_delta: '0',
      reason: 'Cycle count',
    });

    expect(result.inventory.on_hand).toBe('15');
    expect(result.inventory.available).toBe('13');
    expect(result.movement.on_hand_delta).toBe('5');
  });

  it('rejects goods receipt when received_qty != accepted_qty + rejected_qty', async () => {
    const { service } = createService();

    await expect(
      service.createGoodsReceipt('5', '99', {
        supplier_purchase_order_id: '1',
        items: [
          {
            supplier_purchase_order_item_id: '2',
            received_qty: '10',
            accepted_qty: '7',
            rejected_qty: '2',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('receives goods atomically and marks PO received', async () => {
    const { service, tx } = createService();
    tx.supplierPurchaseOrder.findFirst.mockResolvedValue({
      id: 1n,
      poNumber: 'SPO-20261213-ABC123',
      warehouseId: 3n,
      status: 'ordered',
      itemsBySeller: [
        {
          id: 2n,
          listingVariantId: 10n,
          quantity: new Prisma.Decimal('10'),
          goodsReceiptItems: [],
        },
      ],
    });
    tx.goodsReceipt.create.mockResolvedValue({ id: 50n });
    tx.goodsReceiptItem.create.mockResolvedValue({ id: 60n });
    tx.inventoryLevel.findUnique.mockResolvedValue(null);
    tx.inventoryLevel.upsert.mockResolvedValue({});
    tx.stockMovement.create.mockResolvedValue({});
    tx.supplierPurchaseOrder.update.mockResolvedValue({});
    tx.goodsReceipt.findUniqueOrThrow.mockResolvedValue({
      id: 50n,
      sellerId: 5n,
      supplierPurchaseOrderId: 1n,
      grnNumber: 'GRN-20261213-XYZ789',
      receivedAt: now,
      notes: null,
      createdAt: now,
      supplierPurchaseOrder: {
        id: 1n,
        poNumber: 'SPO-20261213-ABC123',
        supplier: { name: 'Global Supply' },
        warehouse: { name: 'Main WH' },
      },
      items: [
        {
          id: 60n,
          supplierPurchaseOrderItemId: 2n,
          receivedQty: new Prisma.Decimal('10'),
          acceptedQty: new Prisma.Decimal('10'),
          rejectedQty: new Prisma.Decimal('0'),
          note: null,
          supplierPurchaseOrderItem: {
            id: 2n,
            listingVariant: {
              sku: 'SKU-1',
              product: { name: 'PLC' },
              productVariant: { name: '24V' },
            },
          },
        },
      ],
    });

    const grn = await service.createGoodsReceipt('5', '99', {
      supplier_purchase_order_id: '1',
      items: [
        {
          supplier_purchase_order_item_id: '2',
          received_qty: '10',
          accepted_qty: '10',
          rejected_qty: '0',
        },
      ],
    });

    expect(grn.grn_number).toBe('GRN-20261213-XYZ789');
    expect(tx.stockMovement.create).toHaveBeenCalledTimes(1);
    expect(tx.supplierPurchaseOrder.update).toHaveBeenCalledWith({
      where: { id: 1n },
      data: { status: 'received' },
    });
  });
});

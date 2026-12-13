import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type {
  CreateGoodsReceiptInput,
  CreateStockAdjustmentInput,
  CreateSupplierPoInput,
  GoodsReceiptResponseDto,
  InventoryLevelResponseDto,
  ListGoodsReceiptsQuery,
  ListInventoryQuery,
  ListStockMovementsQuery,
  ListSupplierPosQuery,
  PaginatedGoodsReceiptsDto,
  PaginatedInventoryLevelsDto,
  PaginatedStockMovementsDto,
  PaginatedSupplierPosDto,
  SellerInventoryOptionsDto,
  StockMovementResponseDto,
  SupplierPoResponseDto,
  UpdateInventoryLevelInput,
  UpdateSupplierPoInput,
} from './dto/seller-inventory.dto';

function parseId(value: string, label: string): bigint {
  if (!/^\d+$/.test(value)) {
    throw new BadRequestException(`Invalid ${label}`);
  }
  return BigInt(value);
}

function formatDecimal(value: Prisma.Decimal | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const str = value.toString();
  if (!str.includes('.')) return str;
  return str.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
}

function generateDocNumber(prefix: string): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${rand}`;
}

const inventoryInclude = {
  warehouse: { select: { id: true, name: true, code: true } },
  listingVariant: {
    select: {
      id: true,
      sku: true,
      unitCode: true,
      product: { select: { name: true } },
      productVariant: { select: { name: true } },
    },
  },
} satisfies Prisma.InventoryLevelInclude;

type InventoryWithRelations = Prisma.InventoryLevelGetPayload<{ include: typeof inventoryInclude }>;

const poInclude = {
  supplier: { select: { id: true, name: true } },
  warehouse: { select: { id: true, name: true } },
  itemsBySeller: {
    orderBy: { id: 'asc' },
    include: {
      listingVariant: {
        select: {
          id: true,
          sku: true,
          unitCode: true,
          product: { select: { name: true } },
          productVariant: { select: { name: true } },
        },
      },
      goodsReceiptItems: {
        select: { acceptedQty: true },
      },
    },
  },
  _count: { select: { goodsReceipts: true } },
} satisfies Prisma.SupplierPurchaseOrderInclude;

type PoWithRelations = Prisma.SupplierPurchaseOrderGetPayload<{ include: typeof poInclude }>;

const grnInclude = {
  supplierPurchaseOrder: {
    select: {
      id: true,
      poNumber: true,
      supplier: { select: { name: true } },
      warehouse: { select: { name: true } },
    },
  },
  items: {
    orderBy: { id: 'asc' },
    include: {
      supplierPurchaseOrderItem: {
        select: {
          id: true,
          listingVariant: {
            select: {
              sku: true,
              product: { select: { name: true } },
              productVariant: { select: { name: true } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.GoodsReceiptInclude;

type GrnWithRelations = Prisma.GoodsReceiptGetPayload<{ include: typeof grnInclude }>;

@Injectable()
export class SellerInventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async getOptions(sellerIdRaw: string): Promise<SellerInventoryOptionsDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');

    const [warehouses, suppliers, variants, currencies] = await Promise.all([
      this.prisma.warehouse.findMany({
        where: { sellerId, isActive: true },
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
        select: { id: true, name: true, code: true, isDefault: true },
      }),
      this.prisma.supplier.findMany({
        where: { sellerId, isActive: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, countryCode: true },
      }),
      this.prisma.listingVariant.findMany({
        where: { sellerId, isActive: true },
        orderBy: { sku: 'asc' },
        select: {
          id: true,
          sku: true,
          unitCode: true,
          currencyCode: true,
          product: { select: { name: true } },
          productVariant: { select: { name: true } },
        },
      }),
      this.prisma.currency.findMany({
        where: { isActive: true },
        orderBy: { code: 'asc' },
        select: { code: true, name: true, symbol: true, minorUnit: true },
      }),
    ]);

    return {
      warehouses: warehouses.map((w) => ({
        id: w.id.toString(),
        name: w.name,
        code: w.code,
        is_default: w.isDefault,
      })),
      suppliers: suppliers.map((s) => ({
        id: s.id.toString(),
        name: s.name,
        country_code: s.countryCode,
      })),
      listing_variants: variants.map((v) => ({
        id: v.id.toString(),
        sku: v.sku,
        product_name: v.product.name,
        variant_name: v.productVariant.name,
        unit_code: v.unitCode,
        currency_code: v.currencyCode,
      })),
      currencies: currencies.map((c) => ({
        code: c.code,
        name: c.name,
        symbol: c.symbol,
        minor_unit: c.minorUnit,
      })),
    };
  }

  // ---------------------------------------------------------------------------
  // Inventory Levels & Manual Adjustments
  // ---------------------------------------------------------------------------

  async listInventory(
    sellerIdRaw: string,
    query: ListInventoryQuery,
  ): Promise<PaginatedInventoryLevelsDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.InventoryLevelWhereInput = { sellerId };
    if (query.warehouse_id) {
      where.warehouseId = parseId(query.warehouse_id, 'warehouse_id');
    }
    if (query.search) {
      where.OR = [
        { listingVariant: { sku: { contains: query.search, mode: 'insensitive' } } },
        { listingVariant: { product: { name: { contains: query.search, mode: 'insensitive' } } } },
        { warehouse: { name: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    if (query.low_stock) {
      const allRows = await this.prisma.inventoryLevel.findMany({
        where: { ...where, reorderPoint: { not: null } },
        include: inventoryInclude,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      });
      const filtered = allRows.filter(
        (r) => r.reorderPoint !== null && r.available.lte(r.reorderPoint),
      );
      const paged = filtered.slice(skip, skip + query.limit);
      return {
        data: paged.map((row) => this.toInventoryDto(row)),
        meta: {
          page: query.page,
          limit: query.limit,
          total: filtered.length,
          total_pages: Math.max(1, Math.ceil(filtered.length / query.limit)),
        },
      };
    }

    const [rows, total] = await Promise.all([
      this.prisma.inventoryLevel.findMany({
        where,
        include: inventoryInclude,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.inventoryLevel.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.toInventoryDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async updateInventoryLevel(
    sellerIdRaw: string,
    inventoryIdRaw: string,
    input: UpdateInventoryLevelInput,
  ): Promise<InventoryLevelResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const inventoryId = parseId(inventoryIdRaw, 'inventory_id');

    const existing = await this.prisma.inventoryLevel.findFirst({
      where: { id: inventoryId, sellerId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Inventory level not found');
    }

    const updated = await this.prisma.inventoryLevel.update({
      where: { id: inventoryId },
      data: {
        reorderPoint: input.reorder_point !== null ? new Prisma.Decimal(input.reorder_point) : null,
      },
      include: inventoryInclude,
    });

    return this.toInventoryDto(updated);
  }

  async createAdjustment(
    sellerIdRaw: string,
    userIdRaw: string,
    input: CreateStockAdjustmentInput,
  ): Promise<{ inventory: InventoryLevelResponseDto; movement: StockMovementResponseDto }> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const userId = parseId(userIdRaw, 'user_id');
    const warehouseId = parseId(input.warehouse_id, 'warehouse_id');
    const listingVariantId = parseId(input.listing_variant_id, 'listing_variant_id');

    const onHandDelta = new Prisma.Decimal(input.on_hand_delta);
    const reservedDelta = new Prisma.Decimal(input.reserved_delta);

    const [warehouse, variant] = await Promise.all([
      this.prisma.warehouse.findFirst({
        where: { id: warehouseId, sellerId },
        select: { id: true },
      }),
      this.prisma.listingVariant.findFirst({
        where: { id: listingVariantId, sellerId },
        select: { id: true },
      }),
    ]);
    if (!warehouse) {
      throw new NotFoundException('Warehouse not found for this seller');
    }
    if (!variant) {
      throw new NotFoundException('Listing variant not found for this seller');
    }

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.inventoryLevel.findUnique({
        where: {
          warehouseId_listingVariantId: { warehouseId, listingVariantId },
        },
      });

      const nextOnHand = (current?.onHand ?? new Prisma.Decimal(0)).add(onHandDelta);
      const nextReserved = (current?.reserved ?? new Prisma.Decimal(0)).add(reservedDelta);

      if (nextOnHand.lt(0)) {
        throw new BadRequestException('Adjustment would result in negative on_hand stock');
      }
      if (nextReserved.lt(0)) {
        throw new BadRequestException('Adjustment would result in negative reserved stock');
      }
      if (nextReserved.gt(nextOnHand)) {
        throw new BadRequestException('Reserved stock cannot exceed on_hand stock');
      }

      const nextAvailable = nextOnHand.sub(nextReserved);

      const inventory = await tx.inventoryLevel.upsert({
        where: {
          warehouseId_listingVariantId: { warehouseId, listingVariantId },
        },
        create: {
          sellerId,
          warehouseId,
          listingVariantId,
          onHand: nextOnHand,
          reserved: nextReserved,
          available: nextAvailable,
        },
        update: {
          onHand: nextOnHand,
          reserved: nextReserved,
          available: nextAvailable,
        },
        include: inventoryInclude,
      });

      const movement = await tx.stockMovement.create({
        data: {
          sellerId,
          warehouseId,
          listingVariantId,
          onHandDelta,
          reservedDelta,
          reason: input.reason,
          createdByUserId: userId,
        },
        include: {
          warehouse: { select: { name: true } },
          listingVariant: {
            select: {
              sku: true,
              product: { select: { name: true } },
              productVariant: { select: { name: true } },
            },
          },
          createdBy: { select: { fullName: true } },
        },
      });

      return {
        inventory: this.toInventoryDto(inventory),
        movement: this.toMovementDto(movement),
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Supplier Purchase Orders
  // ---------------------------------------------------------------------------

  async listSupplierPos(
    sellerIdRaw: string,
    query: ListSupplierPosQuery,
  ): Promise<PaginatedSupplierPosDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.SupplierPurchaseOrderWhereInput = { sellerId };
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { poNumber: { contains: query.search, mode: 'insensitive' } },
        { supplierInvoiceNumber: { contains: query.search, mode: 'insensitive' } },
        { supplier: { name: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.supplierPurchaseOrder.findMany({
        where,
        include: poInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.supplierPurchaseOrder.count({ where }),
    ]);

    return {
      data: rows.map((r) => this.toPoDto(r)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getSupplierPo(sellerIdRaw: string, poIdRaw: string): Promise<SupplierPoResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const poId = parseId(poIdRaw, 'supplier_purchase_order_id');

    const row = await this.prisma.supplierPurchaseOrder.findFirst({
      where: { id: poId, sellerId },
      include: poInclude,
    });
    if (!row) {
      throw new NotFoundException('Supplier purchase order not found');
    }

    return this.toPoDto(row);
  }

  async createSupplierPo(
    sellerIdRaw: string,
    userIdRaw: string,
    input: CreateSupplierPoInput,
  ): Promise<SupplierPoResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const userId = parseId(userIdRaw, 'user_id');
    const supplierId = parseId(input.supplier_id, 'supplier_id');
    const warehouseId = parseId(input.warehouse_id, 'warehouse_id');

    const variantIds = input.items.map((item) =>
      parseId(item.listing_variant_id, 'listing_variant_id'),
    );
    const uniqueVariantIds = Array.from(new Set(variantIds.map((v) => v.toString())));
    if (uniqueVariantIds.length !== input.items.length) {
      throw new BadRequestException('Duplicate listing_variant_id entries in purchase order');
    }

    const [seller, supplier, warehouse, currency, variants] = await Promise.all([
      this.prisma.seller.findUnique({
        where: { id: sellerId },
        select: { defaultCurrencyCode: true },
      }),
      this.prisma.supplier.findFirst({
        where: { id: supplierId, sellerId },
        select: { id: true },
      }),
      this.prisma.warehouse.findFirst({
        where: { id: warehouseId, sellerId },
        select: { id: true },
      }),
      this.prisma.currency.findUnique({
        where: { code: input.currency_code },
        select: { code: true, isActive: true },
      }),
      this.prisma.listingVariant.findMany({
        where: { id: { in: variantIds }, sellerId },
        select: { id: true },
      }),
    ]);

    if (!seller) throw new NotFoundException('Seller not found');
    if (!supplier) throw new NotFoundException('Supplier not found for this seller');
    if (!warehouse) throw new NotFoundException('Warehouse not found for this seller');
    if (!currency || !currency.isActive) {
      throw new BadRequestException(`Currency "${input.currency_code}" is invalid or inactive`);
    }
    if (variants.length !== input.items.length) {
      throw new BadRequestException('One or more listing variants do not belong to this seller');
    }

    const baseCurrencyCode = input.base_currency_code ?? seller.defaultCurrencyCode;
    const baseCurrency = await this.prisma.currency.findUnique({
      where: { code: baseCurrencyCode },
      select: { code: true, isActive: true },
    });
    if (!baseCurrency || !baseCurrency.isActive) {
      throw new BadRequestException(`Base currency "${baseCurrencyCode}" is invalid or inactive`);
    }

    const exchangeRate =
      input.exchange_rate !== undefined
        ? new Prisma.Decimal(input.exchange_rate)
        : currency.code === baseCurrency.code
          ? new Prisma.Decimal(1)
          : await this.resolveExchangeRate(currency.code, baseCurrency.code);

    const total = input.items.reduce(
      (sum, item) =>
        sum.add(new Prisma.Decimal(item.quantity).mul(new Prisma.Decimal(item.unit_cost))),
      new Prisma.Decimal(0),
    );
    const baseTotal = total.mul(exchangeRate);

    const created = await this.prisma.supplierPurchaseOrder.create({
      data: {
        sellerId,
        supplierId,
        warehouseId,
        poNumber: generateDocNumber('SPO'),
        status: input.status,
        currencyCode: currency.code,
        total,
        baseCurrencyCode: baseCurrency.code,
        exchangeRate,
        baseTotal,
        expectedOn: input.expected_on ? new Date(`${input.expected_on}T00:00:00.000Z`) : null,
        supplierInvoiceNumber: input.supplier_invoice_number ?? null,
        notes: input.notes ?? null,
        createdByUserId: userId,
        itemsBySeller: {
          create: input.items.map((item) => ({
            listingVariantId: parseId(item.listing_variant_id, 'listing_variant_id'),
            currencyCode: currency.code,
            quantity: new Prisma.Decimal(item.quantity),
            unitCost: new Prisma.Decimal(item.unit_cost),
          })),
        },
      },
      include: poInclude,
    });

    return this.toPoDto(created);
  }

  async updateSupplierPo(
    sellerIdRaw: string,
    poIdRaw: string,
    input: UpdateSupplierPoInput,
  ): Promise<SupplierPoResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const poId = parseId(poIdRaw, 'supplier_purchase_order_id');

    const existing = await this.prisma.supplierPurchaseOrder.findFirst({
      where: { id: poId, sellerId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Supplier purchase order not found');
    }

    const updated = await this.prisma.supplierPurchaseOrder.update({
      where: { id: poId },
      data: {
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.expected_on !== undefined
          ? {
              expectedOn: input.expected_on ? new Date(`${input.expected_on}T00:00:00.000Z`) : null,
            }
          : {}),
        ...(input.supplier_invoice_number !== undefined
          ? { supplierInvoiceNumber: input.supplier_invoice_number }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      include: poInclude,
    });

    return this.toPoDto(updated);
  }

  // ---------------------------------------------------------------------------
  // Goods Receipt Notes (GRN)
  // ---------------------------------------------------------------------------

  async listGoodsReceipts(
    sellerIdRaw: string,
    query: ListGoodsReceiptsQuery,
  ): Promise<PaginatedGoodsReceiptsDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.GoodsReceiptWhereInput = { sellerId };
    if (query.supplier_purchase_order_id) {
      where.supplierPurchaseOrderId = parseId(
        query.supplier_purchase_order_id,
        'supplier_purchase_order_id',
      );
    }

    const [rows, total] = await Promise.all([
      this.prisma.goodsReceipt.findMany({
        where,
        include: grnInclude,
        orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.goodsReceipt.count({ where }),
    ]);

    return {
      data: rows.map((r) => this.toGrnDto(r)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async createGoodsReceipt(
    sellerIdRaw: string,
    userIdRaw: string,
    input: CreateGoodsReceiptInput,
  ): Promise<GoodsReceiptResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const userId = parseId(userIdRaw, 'user_id');
    const poId = parseId(input.supplier_purchase_order_id, 'supplier_purchase_order_id');

    const seenPoItems = new Set<string>();
    for (const item of input.items) {
      if (seenPoItems.has(item.supplier_purchase_order_item_id)) {
        throw new BadRequestException(
          `Duplicate supplier_purchase_order_item_id ${item.supplier_purchase_order_item_id}`,
        );
      }
      seenPoItems.add(item.supplier_purchase_order_item_id);

      const received = new Prisma.Decimal(item.received_qty);
      const accepted = new Prisma.Decimal(item.accepted_qty);
      const rejected = new Prisma.Decimal(item.rejected_qty);
      if (!received.equals(accepted.add(rejected))) {
        throw new BadRequestException('received_qty must equal accepted_qty + rejected_qty');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const po = await tx.supplierPurchaseOrder.findFirst({
        where: { id: poId, sellerId },
        include: {
          itemsBySeller: {
            include: {
              goodsReceiptItems: { select: { acceptedQty: true } },
            },
          },
        },
      });
      if (!po) {
        throw new NotFoundException('Supplier purchase order not found');
      }
      if (po.status === 'cancelled') {
        throw new BadRequestException('Cannot receive goods for a cancelled purchase order');
      }

      const poItemMap = new Map(po.itemsBySeller.map((i) => [i.id.toString(), i]));
      for (const item of input.items) {
        if (!poItemMap.has(item.supplier_purchase_order_item_id)) {
          throw new BadRequestException(
            `PO item "${item.supplier_purchase_order_item_id}" does not belong to this purchase order`,
          );
        }
      }

      const grnNumber = generateDocNumber('GRN');
      const grn = await tx.goodsReceipt.create({
        data: {
          sellerId,
          supplierPurchaseOrderId: poId,
          grnNumber,
          receivedByUserId: userId,
          notes: input.notes ?? null,
        },
      });

      const acceptedAddedByPoItem = new Map<string, Prisma.Decimal>();

      for (const item of input.items) {
        const poItem = poItemMap.get(item.supplier_purchase_order_item_id)!;
        const receivedQty = new Prisma.Decimal(item.received_qty);
        const acceptedQty = new Prisma.Decimal(item.accepted_qty);
        const rejectedQty = new Prisma.Decimal(item.rejected_qty);

        const grnItem = await tx.goodsReceiptItem.create({
          data: {
            goodsReceiptId: grn.id,
            supplierPurchaseOrderId: poId,
            supplierPurchaseOrderItemId: poItem.id,
            receivedQty,
            acceptedQty,
            rejectedQty,
            note: item.note ?? null,
          },
        });

        if (acceptedQty.gt(0)) {
          const currentLevel = await tx.inventoryLevel.findUnique({
            where: {
              warehouseId_listingVariantId: {
                warehouseId: po.warehouseId,
                listingVariantId: poItem.listingVariantId,
              },
            },
          });
          const nextOnHand = (currentLevel?.onHand ?? new Prisma.Decimal(0)).add(acceptedQty);
          const reserved = currentLevel?.reserved ?? new Prisma.Decimal(0);
          const nextAvailable = nextOnHand.sub(reserved);

          await tx.inventoryLevel.upsert({
            where: {
              warehouseId_listingVariantId: {
                warehouseId: po.warehouseId,
                listingVariantId: poItem.listingVariantId,
              },
            },
            create: {
              sellerId,
              warehouseId: po.warehouseId,
              listingVariantId: poItem.listingVariantId,
              onHand: nextOnHand,
              reserved,
              available: nextAvailable,
            },
            update: {
              onHand: nextOnHand,
              available: nextAvailable,
            },
          });

          await tx.stockMovement.create({
            data: {
              sellerId,
              warehouseId: po.warehouseId,
              listingVariantId: poItem.listingVariantId,
              onHandDelta: acceptedQty,
              reservedDelta: new Prisma.Decimal(0),
              goodsReceiptItemId: grnItem.id,
              reason: `GRN ${grnNumber} (PO ${po.poNumber})`,
              createdByUserId: userId,
            },
          });

          acceptedAddedByPoItem.set(poItem.id.toString(), acceptedQty);
        }
      }

      // Update PO status based on cumulative accepted quantities
      let allFullyReceived = true;
      let anyReceived = false;
      for (const poItem of po.itemsBySeller) {
        const priorAccepted = poItem.goodsReceiptItems.reduce(
          (sum, g) => sum.add(g.acceptedQty),
          new Prisma.Decimal(0),
        );
        const added = acceptedAddedByPoItem.get(poItem.id.toString()) ?? new Prisma.Decimal(0);
        const totalAccepted = priorAccepted.add(added);
        if (totalAccepted.gt(0)) anyReceived = true;
        if (totalAccepted.lt(poItem.quantity)) allFullyReceived = false;
      }

      const nextStatus = allFullyReceived
        ? 'received'
        : anyReceived
          ? 'partially_received'
          : po.status;
      if (nextStatus !== po.status) {
        await tx.supplierPurchaseOrder.update({
          where: { id: poId },
          data: { status: nextStatus },
        });
      }

      const fullGrn = await tx.goodsReceipt.findUniqueOrThrow({
        where: { id: grn.id },
        include: grnInclude,
      });

      return this.toGrnDto(fullGrn);
    });
  }

  // ---------------------------------------------------------------------------
  // Stock Movement Audit Ledger
  // ---------------------------------------------------------------------------

  async listStockMovements(
    sellerIdRaw: string,
    query: ListStockMovementsQuery,
  ): Promise<PaginatedStockMovementsDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.StockMovementWhereInput = { sellerId };
    if (query.warehouse_id) {
      where.warehouseId = parseId(query.warehouse_id, 'warehouse_id');
    }
    if (query.listing_variant_id) {
      where.listingVariantId = parseId(query.listing_variant_id, 'listing_variant_id');
    }

    const [rows, total] = await Promise.all([
      this.prisma.stockMovement.findMany({
        where,
        include: {
          warehouse: { select: { name: true } },
          listingVariant: {
            select: {
              sku: true,
              product: { select: { name: true } },
              productVariant: { select: { name: true } },
            },
          },
          createdBy: { select: { fullName: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.stockMovement.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.toMovementDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  private async resolveExchangeRate(fromCode: string, toCode: string): Promise<Prisma.Decimal> {
    const rate = await this.prisma.exchangeRate.findFirst({
      where: { baseCurrencyCode: fromCode, quoteCurrencyCode: toCode },
      orderBy: { effectiveAt: 'desc' },
      select: { rate: true },
    });
    if (!rate) {
      throw new BadRequestException(
        `No exchange rate found for ${fromCode} -> ${toCode}. Please provide exchange_rate explicitly.`,
      );
    }
    return rate.rate;
  }

  private toInventoryDto(r: InventoryWithRelations): InventoryLevelResponseDto {
    const isLowStock = r.reorderPoint !== null && r.available.lte(r.reorderPoint);
    return {
      id: r.id.toString(),
      seller_id: r.sellerId.toString(),
      warehouse_id: r.warehouseId.toString(),
      warehouse_name: r.warehouse.name,
      warehouse_code: r.warehouse.code,
      listing_variant_id: r.listingVariantId.toString(),
      sku: r.listingVariant.sku,
      product_name: r.listingVariant.product.name,
      variant_name: r.listingVariant.productVariant.name,
      unit_code: r.listingVariant.unitCode,
      on_hand: formatDecimal(r.onHand) ?? '0',
      reserved: formatDecimal(r.reserved) ?? '0',
      available: formatDecimal(r.available) ?? '0',
      reorder_point: formatDecimal(r.reorderPoint),
      is_low_stock: isLowStock,
      updated_at: r.updatedAt.toISOString(),
    };
  }

  private toPoDto(r: PoWithRelations): SupplierPoResponseDto {
    return {
      id: r.id.toString(),
      seller_id: r.sellerId.toString(),
      po_number: r.poNumber,
      status: r.status,
      supplier_id: r.supplierId.toString(),
      supplier_name: r.supplier.name,
      warehouse_id: r.warehouseId.toString(),
      warehouse_name: r.warehouse.name,
      currency_code: r.currencyCode,
      total: formatDecimal(r.total) ?? '0',
      base_currency_code: r.baseCurrencyCode,
      exchange_rate: formatDecimal(r.exchangeRate) ?? '1',
      base_total: formatDecimal(r.baseTotal) ?? '0',
      expected_on: r.expectedOn ? r.expectedOn.toISOString().slice(0, 10) : null,
      supplier_invoice_number: r.supplierInvoiceNumber,
      notes: r.notes,
      items_count: r.itemsBySeller.length,
      receipts_count: r._count.goodsReceipts,
      items: r.itemsBySeller.map((item) => {
        const accepted = item.goodsReceiptItems.reduce(
          (sum, g) => sum.add(g.acceptedQty),
          new Prisma.Decimal(0),
        );
        return {
          id: item.id.toString(),
          listing_variant_id: item.listingVariantId.toString(),
          sku: item.listingVariant.sku,
          product_name: item.listingVariant.product.name,
          variant_name: item.listingVariant.productVariant.name,
          unit_code: item.listingVariant.unitCode,
          currency_code: item.currencyCode,
          quantity: formatDecimal(item.quantity) ?? '0',
          received_accepted_qty: formatDecimal(accepted) ?? '0',
          unit_cost: formatDecimal(item.unitCost) ?? '0',
          line_total: formatDecimal(item.quantity.mul(item.unitCost)) ?? '0',
        };
      }),
      created_at: r.createdAt.toISOString(),
      updated_at: r.updatedAt.toISOString(),
    };
  }

  private toGrnDto(r: GrnWithRelations): GoodsReceiptResponseDto {
    return {
      id: r.id.toString(),
      seller_id: r.sellerId.toString(),
      supplier_purchase_order_id: r.supplierPurchaseOrderId.toString(),
      po_number: r.supplierPurchaseOrder.poNumber,
      warehouse_name: r.supplierPurchaseOrder.warehouse.name,
      supplier_name: r.supplierPurchaseOrder.supplier.name,
      grn_number: r.grnNumber,
      received_at: r.receivedAt.toISOString(),
      notes: r.notes,
      items: r.items.map((item) => ({
        id: item.id.toString(),
        supplier_purchase_order_item_id: item.supplierPurchaseOrderItemId.toString(),
        sku: item.supplierPurchaseOrderItem.listingVariant.sku,
        product_name: item.supplierPurchaseOrderItem.listingVariant.product.name,
        variant_name: item.supplierPurchaseOrderItem.listingVariant.productVariant.name,
        received_qty: formatDecimal(item.receivedQty) ?? '0',
        accepted_qty: formatDecimal(item.acceptedQty) ?? '0',
        rejected_qty: formatDecimal(item.rejectedQty) ?? '0',
        note: item.note,
      })),
      created_at: r.createdAt.toISOString(),
    };
  }

  private toMovementDto(m: {
    id: bigint;
    sellerId: bigint;
    warehouseId: bigint;
    listingVariantId: bigint;
    onHandDelta: Prisma.Decimal;
    reservedDelta: Prisma.Decimal;
    goodsReceiptItemId: bigint | null;
    orderItemId: bigint | null;
    reason: string | null;
    createdAt: Date;
    warehouse: { name: string };
    listingVariant: {
      sku: string;
      product: { name: string };
      productVariant: { name: string };
    };
    createdBy: { fullName: string } | null;
  }): StockMovementResponseDto {
    return {
      id: m.id.toString(),
      seller_id: m.sellerId.toString(),
      warehouse_id: m.warehouseId.toString(),
      warehouse_name: m.warehouse.name,
      listing_variant_id: m.listingVariantId.toString(),
      sku: m.listingVariant.sku,
      product_name: m.listingVariant.product.name,
      variant_name: m.listingVariant.productVariant.name,
      on_hand_delta: formatDecimal(m.onHandDelta) ?? '0',
      reserved_delta: formatDecimal(m.reservedDelta) ?? '0',
      goods_receipt_item_id: m.goodsReceiptItemId ? m.goodsReceiptItemId.toString() : null,
      order_item_id: m.orderItemId ? m.orderItemId.toString() : null,
      reason: m.reason,
      created_by_name: m.createdBy?.fullName ?? null,
      created_at: m.createdAt.toISOString(),
    };
  }
}

import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import { type Prisma, type Supplier, type Warehouse } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { parseNumericId } from '../../common/utils/invitation.util';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { type SellerActionResponseDto } from './dto/seller.dto';
import {
  type CreateSupplierInput,
  type CreateWarehouseInput,
  type ListSellerMasterDataQuery,
  type PaginatedSuppliersDto,
  type PaginatedWarehousesDto,
  type SupplierDto,
  type UpdateSupplierInput,
  type UpdateWarehouseInput,
  type WarehouseDto,
} from './dto/warehouse-supplier.dto';

@Injectable()
export class SellerMasterDataService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  async listWarehouses(
    rawSellerId: string,
    query: ListSellerMasterDataQuery,
  ): Promise<PaginatedWarehousesDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const where: Prisma.WarehouseWhereInput = {
      sellerId,
      ...(query.is_active !== undefined ? { isActive: query.is_active } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { code: { contains: query.search, mode: 'insensitive' } },
              { city: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      this.prisma.warehouse.findMany({
        where,
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.warehouse.count({ where }),
    ]);

    return {
      items: items.map((w) => this.toWarehouseDto(w)),
      total,
      page: query.page,
      limit: query.limit,
      total_pages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  async createWarehouse(
    rawSellerId: string,
    rawActorId: string,
    input: CreateWarehouseInput,
  ): Promise<WarehouseDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const created = await this.prisma.$transaction(async (tx) => {
      await this.assertActiveCountryTx(tx, input.country_code);
      await this.assertWarehouseUniqueTx(tx, sellerId, input.code, input.name);

      if (input.is_default) {
        await tx.warehouse.updateMany({
          where: { sellerId, isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.warehouse.create({
        data: {
          sellerId,
          name: input.name,
          code: input.code,
          phone: input.phone ?? null,
          line1: input.line1,
          line2: input.line2 ?? null,
          city: input.city,
          region: input.region ?? null,
          postalCode: input.postal_code ?? null,
          countryCode: input.country_code,
          isDefault: input.is_default,
          isActive: input.is_active,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_WAREHOUSE_CREATED',
      entityType: 'warehouse',
      entityId: created.id.toString(),
      newValues: { seller_id: rawSellerId, code: created.code },
    });

    return this.toWarehouseDto(created);
  }

  async updateWarehouse(
    rawSellerId: string,
    rawWarehouseId: string,
    rawActorId: string,
    input: UpdateWarehouseInput,
  ): Promise<WarehouseDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const warehouseId = parseNumericId(rawWarehouseId, 'warehouse ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.warehouse.findFirst({
        where: { id: warehouseId, sellerId },
      });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Warehouse not found',
        });
      }

      if (input.country_code) {
        await this.assertActiveCountryTx(tx, input.country_code);
      }

      await this.assertWarehouseUniqueTx(
        tx,
        sellerId,
        input.code !== undefined && input.code !== existing.code ? input.code : undefined,
        input.name !== undefined && input.name !== existing.name ? input.name : undefined,
        warehouseId,
      );

      if (input.is_default) {
        await tx.warehouse.updateMany({
          where: { sellerId, isDefault: true, id: { not: warehouseId } },
          data: { isDefault: false },
        });
      }

      return tx.warehouse.update({
        where: { id: warehouseId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.code !== undefined ? { code: input.code } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.line1 !== undefined ? { line1: input.line1 } : {}),
          ...(input.line2 !== undefined ? { line2: input.line2 } : {}),
          ...(input.city !== undefined ? { city: input.city } : {}),
          ...(input.region !== undefined ? { region: input.region } : {}),
          ...(input.postal_code !== undefined ? { postalCode: input.postal_code } : {}),
          ...(input.country_code !== undefined ? { countryCode: input.country_code } : {}),
          ...(input.is_default !== undefined ? { isDefault: input.is_default } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_WAREHOUSE_UPDATED',
      entityType: 'warehouse',
      entityId: updated.id.toString(),
      newValues: { seller_id: rawSellerId, code: updated.code },
    });

    return this.toWarehouseDto(updated);
  }

  async setDefaultWarehouse(
    rawSellerId: string,
    rawWarehouseId: string,
    rawActorId: string,
  ): Promise<WarehouseDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const warehouseId = parseNumericId(rawWarehouseId, 'warehouse ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.warehouse.findFirst({
        where: { id: warehouseId, sellerId },
      });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Warehouse not found',
        });
      }

      await tx.warehouse.updateMany({
        where: { sellerId, isDefault: true, id: { not: warehouseId } },
        data: { isDefault: false },
      });

      return tx.warehouse.update({
        where: { id: warehouseId },
        data: { isDefault: true, isActive: true },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_WAREHOUSE_SET_DEFAULT',
      entityType: 'warehouse',
      entityId: updated.id.toString(),
      newValues: { seller_id: rawSellerId },
    });

    return this.toWarehouseDto(updated);
  }

  async deleteWarehouse(
    rawSellerId: string,
    rawWarehouseId: string,
    rawActorId: string,
  ): Promise<SellerActionResponseDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const warehouseId = parseNumericId(rawWarehouseId, 'warehouse ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const existing = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, sellerId },
      select: { id: true, code: true },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Warehouse not found',
      });
    }

    await this.prisma.warehouse.delete({ where: { id: warehouseId } });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_WAREHOUSE_DELETED',
      entityType: 'warehouse',
      entityId: rawWarehouseId,
      oldValues: { seller_id: rawSellerId, code: existing.code },
    });

    return { success: true, message: 'Warehouse deleted' };
  }

  async listSuppliers(
    rawSellerId: string,
    query: ListSellerMasterDataQuery,
  ): Promise<PaginatedSuppliersDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const where: Prisma.SupplierWhereInput = {
      sellerId,
      ...(query.is_active !== undefined ? { isActive: query.is_active } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { contactName: { contains: query.search, mode: 'insensitive' } },
              { taxId: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      this.prisma.supplier.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.supplier.count({ where }),
    ]);

    return {
      items: items.map((s) => this.toSupplierDto(s)),
      total,
      page: query.page,
      limit: query.limit,
      total_pages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  async createSupplier(
    rawSellerId: string,
    rawActorId: string,
    input: CreateSupplierInput,
  ): Promise<SupplierDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const created = await this.prisma.$transaction(async (tx) => {
      await this.assertActiveCountryTx(tx, input.country_code);
      await this.assertSupplierUniqueTx(tx, sellerId, {
        name: input.name,
        countryCode: input.country_code,
        taxId: input.tax_id ?? null,
      });

      return tx.supplier.create({
        data: {
          sellerId,
          name: input.name,
          contactName: input.contact_name ?? null,
          email: input.email ?? null,
          phone: input.phone ?? null,
          address: input.address ?? null,
          countryCode: input.country_code,
          region: input.region ?? null,
          taxId: input.tax_id ?? null,
          isActive: input.is_active,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_SUPPLIER_CREATED',
      entityType: 'supplier',
      entityId: created.id.toString(),
      newValues: { seller_id: rawSellerId, name: created.name },
    });

    return this.toSupplierDto(created);
  }

  async updateSupplier(
    rawSellerId: string,
    rawSupplierId: string,
    rawActorId: string,
    input: UpdateSupplierInput,
  ): Promise<SupplierDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const supplierId = parseNumericId(rawSupplierId, 'supplier ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.supplier.findFirst({
        where: { id: supplierId, sellerId },
      });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Supplier not found',
        });
      }

      if (input.country_code) {
        await this.assertActiveCountryTx(tx, input.country_code);
      }

      const nextCountry = input.country_code ?? existing.countryCode;
      const nextTaxId = input.tax_id !== undefined ? input.tax_id : existing.taxId;
      await this.assertSupplierUniqueTx(
        tx,
        sellerId,
        {
          name: input.name !== undefined && input.name !== existing.name ? input.name : undefined,
          countryCode: nextCountry,
          taxId:
            nextTaxId && (nextCountry !== existing.countryCode || nextTaxId !== existing.taxId)
              ? nextTaxId
              : null,
        },
        supplierId,
      );

      return tx.supplier.update({
        where: { id: supplierId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.contact_name !== undefined ? { contactName: input.contact_name } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.address !== undefined ? { address: input.address } : {}),
          ...(input.country_code !== undefined ? { countryCode: input.country_code } : {}),
          ...(input.region !== undefined ? { region: input.region } : {}),
          ...(input.tax_id !== undefined ? { taxId: input.tax_id } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_SUPPLIER_UPDATED',
      entityType: 'supplier',
      entityId: updated.id.toString(),
      newValues: { seller_id: rawSellerId, name: updated.name },
    });

    return this.toSupplierDto(updated);
  }

  async deleteSupplier(
    rawSellerId: string,
    rawSupplierId: string,
    rawActorId: string,
  ): Promise<SellerActionResponseDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const supplierId = parseNumericId(rawSupplierId, 'supplier ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const existing = await this.prisma.supplier.findFirst({
      where: { id: supplierId, sellerId },
      select: { id: true, name: true },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Supplier not found',
      });
    }

    await this.prisma.supplier.delete({ where: { id: supplierId } });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_SUPPLIER_DELETED',
      entityType: 'supplier',
      entityId: rawSupplierId,
      oldValues: { seller_id: rawSellerId, name: existing.name },
    });

    return { success: true, message: 'Supplier deleted' };
  }

  private async assertActiveCountryTx(
    tx: Prisma.TransactionClient,
    countryCode: string,
  ): Promise<void> {
    if (!('country' in tx) || !tx.country) {
      return;
    }
    const country = await tx.country.findUnique({
      where: { code: countryCode },
      select: { code: true, isActive: true },
    });
    if (!country || !country.isActive) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.VALIDATION_ERROR,
        message: `Unsupported or inactive country_code: ${countryCode}`,
      });
    }
  }

  private async assertWarehouseUniqueTx(
    tx: Prisma.TransactionClient,
    sellerId: bigint,
    code?: string,
    name?: string,
    excludeId?: bigint,
  ): Promise<void> {
    if (code) {
      const codeConflict = await tx.warehouse.findFirst({
        where: {
          code,
          ...(excludeId !== undefined ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (codeConflict) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Warehouse code "${code}" is already in use`,
        });
      }
    }

    if (name) {
      const nameConflict = await tx.warehouse.findFirst({
        where: {
          sellerId,
          name,
          ...(excludeId !== undefined ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (nameConflict) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Warehouse name "${name}" already exists for this store`,
        });
      }
    }
  }

  private async assertSupplierUniqueTx(
    tx: Prisma.TransactionClient,
    sellerId: bigint,
    input: { name?: string; countryCode: string; taxId: string | null },
    excludeId?: bigint,
  ): Promise<void> {
    if (input.name) {
      const nameConflict = await tx.supplier.findFirst({
        where: {
          sellerId,
          name: input.name,
          ...(excludeId !== undefined ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (nameConflict) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Supplier name "${input.name}" already exists for this store`,
        });
      }
    }

    if (input.taxId) {
      const taxConflict = await tx.supplier.findFirst({
        where: {
          sellerId,
          countryCode: input.countryCode,
          taxId: input.taxId,
          ...(excludeId !== undefined ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (taxConflict) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'A supplier with this tax_id already exists in this country',
        });
      }
    }
  }

  private toWarehouseDto(w: Warehouse): WarehouseDto {
    return {
      id: w.id.toString(),
      seller_id: w.sellerId.toString(),
      name: w.name,
      code: w.code,
      phone: w.phone ?? null,
      line1: w.line1,
      line2: w.line2 ?? null,
      city: w.city,
      region: w.region ?? null,
      postal_code: w.postalCode ?? null,
      country_code: w.countryCode,
      is_default: w.isDefault,
      is_active: w.isActive,
      created_at: w.createdAt.toISOString(),
      updated_at: w.updatedAt.toISOString(),
    };
  }

  private toSupplierDto(s: Supplier): SupplierDto {
    return {
      id: s.id.toString(),
      seller_id: s.sellerId.toString(),
      name: s.name,
      contact_name: s.contactName ?? null,
      email: s.email ?? null,
      phone: s.phone ?? null,
      address: s.address ?? null,
      country_code: s.countryCode,
      region: s.region ?? null,
      tax_id: s.taxId ?? null,
      is_active: s.isActive,
      created_at: s.createdAt.toISOString(),
      updated_at: s.updatedAt.toISOString(),
    };
  }
}

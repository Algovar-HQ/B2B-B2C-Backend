import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { type Readable } from 'node:stream';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import { StorageService } from '../documents/storage/storage.interface';
import {
  GLOBAL_IMAGE_MAX_FILE_BYTES,
  prepareUploadedImage,
} from '../documents/utils/file-validation.util';
import {
  type AdminAttributeDto,
  type AdminAttributeOptionDto,
  type AdminAttributeOptionsPageDto,
  type AdminAttributesPageDto,
  type AdminBrandDto,
  type AdminBrandsPageDto,
  type AdminCategoryAttributeDto,
  type AdminCategoryDto,
  type CreateAttributeInput,
  type CreateAttributeOptionInput,
  type CreateBrandInput,
  type CreateCategoryInput,
  type PutCategoryAttributesInput,
  type ReorderCategoriesInput,
  type TaxonomyListQuery,
  type UpdateAttributeInput,
  type UpdateAttributeOptionInput,
  type UpdateBrandInput,
  type UpdateCategoryInput,
} from './dto/admin-taxonomy.dto';

@Injectable()
export class AdminTaxonomyService {
  private readonly logger = new Logger(AdminTaxonomyService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly storage?: StorageService,
    @Optional() private readonly config?: AppConfigService,
  ) {}

  private parseId(raw: string, entity: string): bigint {
    if (!/^\d+$/.test(raw)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Invalid ${entity} id "${raw}"`,
      });
    }
    return BigInt(raw);
  }

  // ======================== CATEGORIES ========================

  private toCategoryDto(row: {
    id: bigint;
    parentId: bigint | null;
    name: string;
    slug: string;
    imageUrl: string | null;
    sortOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    parent?: { name: string } | null;
    _count?: { children: number; categoryAttributes: number };
  }): AdminCategoryDto {
    return {
      id: row.id.toString(),
      parent_id: row.parentId ? row.parentId.toString() : null,
      parent_name: row.parent?.name ?? null,
      name: row.name,
      slug: row.slug,
      image_url: row.imageUrl,
      sort_order: row.sortOrder,
      is_active: row.isActive,
      children_count: row._count?.children ?? 0,
      attributes_count: row._count?.categoryAttributes ?? 0,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  async listCategories(): Promise<AdminCategoryDto[]> {
    const rows = await this.prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        parent: { select: { name: true } },
        _count: { select: { children: true, categoryAttributes: true } },
      },
    });
    return rows.map((r) => this.toCategoryDto(r));
  }

  async createCategory(rawActorId: string, input: CreateCategoryInput): Promise<AdminCategoryDto> {
    const actorUserId = BigInt(rawActorId);
    const parentId = input.parent_id ? this.parseId(input.parent_id, 'parent category') : null;

    const created = await this.prisma.$transaction(async (tx) => {
      if (parentId !== null) {
        const parent = await tx.category.findUnique({ where: { id: parentId } });
        if (!parent) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `Parent category "${input.parent_id}" not found`,
          });
        }
      }

      const dup = await tx.category.findUnique({ where: { slug: input.slug } });
      if (dup) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Category slug "${input.slug}" already exists`,
        });
      }

      return tx.category.create({
        data: {
          parentId,
          name: input.name,
          slug: input.slug,
          sortOrder: input.sort_order ?? 0,
          isActive: input.is_active ?? true,
        },
        include: {
          parent: { select: { name: true } },
          _count: { select: { children: true, categoryAttributes: true } },
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_CATEGORY_CREATED',
      entityType: 'category',
      entityId: created.id.toString(),
      newValues: {
        name: created.name,
        slug: created.slug,
        parent_id: created.parentId?.toString() ?? null,
      },
    });

    this.logger.log(`Created category "${created.slug}" by user ${rawActorId}`);
    return this.toCategoryDto(created);
  }

  async updateCategory(
    rawId: string,
    rawActorId: string,
    input: UpdateCategoryInput,
  ): Promise<AdminCategoryDto> {
    const id = this.parseId(rawId, 'category');
    const actorUserId = BigInt(rawActorId);

    const { existing, updated } = await this.prisma.$transaction(async (tx) => {
      const found = await tx.category.findUnique({ where: { id } });
      if (!found) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Category not found',
        });
      }

      if (input.parent_id !== undefined && input.parent_id !== null) {
        const nextParentId = this.parseId(input.parent_id, 'parent category');
        if (nextParentId === id) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: 'A category cannot be its own parent',
          });
        }

        // Cycle check: walk up ancestor chain from nextParentId
        let cursor: bigint | null = nextParentId;
        const visited = new Set<bigint>([id]);
        while (cursor !== null) {
          if (visited.has(cursor)) {
            throw new AppException({
              statusCode: HttpStatus.BAD_REQUEST,
              code: ErrorCode.BAD_REQUEST,
              message: 'Cannot set parent category: circular hierarchy detected',
            });
          }
          visited.add(cursor);
          const node: { parentId: bigint | null } | null = await tx.category.findUnique({
            where: { id: cursor },
            select: { parentId: true },
          });
          if (!node) {
            throw new AppException({
              statusCode: HttpStatus.BAD_REQUEST,
              code: ErrorCode.BAD_REQUEST,
              message: `Parent category "${input.parent_id}" not found`,
            });
          }
          cursor = node.parentId;
        }
      }

      if (input.slug && input.slug !== found.slug) {
        const dup = await tx.category.findUnique({ where: { slug: input.slug } });
        if (dup) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            code: ErrorCode.CONFLICT,
            message: `Category slug "${input.slug}" already exists`,
          });
        }
      }

      const saved = await tx.category.update({
        where: { id },
        data: {
          ...(input.parent_id !== undefined
            ? { parentId: input.parent_id ? BigInt(input.parent_id) : null }
            : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.sort_order !== undefined ? { sortOrder: input.sort_order } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
        include: {
          parent: { select: { name: true } },
          _count: { select: { children: true, categoryAttributes: true } },
        },
      });

      return { existing: found, updated: saved };
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_CATEGORY_UPDATED',
      entityType: 'category',
      entityId: id.toString(),
      oldValues: {
        name: existing.name,
        slug: existing.slug,
        parent_id: existing.parentId?.toString() ?? null,
      },
      newValues: {
        name: updated.name,
        slug: updated.slug,
        parent_id: updated.parentId?.toString() ?? null,
      },
    });

    return this.toCategoryDto(updated);
  }

  async deleteCategory(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'category');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.$transaction(async (tx) => {
      const found = await tx.category.findUnique({ where: { id } });
      if (!found) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Category not found',
        });
      }

      const childrenCount = await tx.category.count({ where: { parentId: id } });
      if (childrenCount > 0) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Cannot delete category "${found.name}": ${childrenCount} child category(ies) still reference it`,
        });
      }

      await tx.category.delete({ where: { id } });
      return found;
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_CATEGORY_DELETED',
      entityType: 'category',
      entityId: id.toString(),
      oldValues: { name: existing.name, slug: existing.slug },
    });

    return { message: 'Category deleted successfully' };
  }

  async reorderCategories(
    rawActorId: string,
    input: ReorderCategoriesInput,
  ): Promise<AdminCategoryDto[]> {
    const actorUserId = BigInt(rawActorId);
    const parentId = input.parent_id ? this.parseId(input.parent_id, 'parent category') : null;
    const uniqueIds = Array.from(new Set(input.ordered_ids)).map((id) => BigInt(id));

    await this.prisma.$transaction(async (tx) => {
      const siblings = await tx.category.findMany({
        where: { id: { in: uniqueIds }, parentId },
        select: { id: true },
      });
      if (siblings.length !== uniqueIds.length) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'All reordered categories must exist under the same parent category',
        });
      }

      for (let i = 0; i < uniqueIds.length; i++) {
        await tx.category.update({
          where: { id: uniqueIds[i] },
          data: { sortOrder: i },
        });
      }
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_CATEGORIES_REORDERED',
      entityType: 'category',
      entityId: input.parent_id ?? 'root',
      newValues: { ordered_ids: input.ordered_ids },
    });

    return this.listCategories();
  }

  // ======================== BRANDS ========================

  private toBrandDto(row: {
    id: bigint;
    name: string;
    slug: string;
    logoUrl: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): AdminBrandDto {
    return {
      id: row.id.toString(),
      name: row.name,
      slug: row.slug,
      logo_url: row.logoUrl,
      is_active: row.isActive,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  async listBrands(query: TaxonomyListQuery): Promise<AdminBrandsPageDto> {
    const q = query.search?.trim();
    const where: Prisma.BrandWhereInput = q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { slug: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {};
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.brand.count({ where }),
      this.prisma.brand.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      items: rows.map((r) => this.toBrandDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createBrand(rawActorId: string, input: CreateBrandInput): Promise<AdminBrandDto> {
    const actorUserId = BigInt(rawActorId);

    const created = await this.prisma.$transaction(async (tx) => {
      const dupName = await tx.brand.findUnique({ where: { name: input.name } });
      if (dupName) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Brand name "${input.name}" already exists`,
        });
      }

      const dupSlug = await tx.brand.findUnique({ where: { slug: input.slug } });
      if (dupSlug) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Brand slug "${input.slug}" already exists`,
        });
      }

      return tx.brand.create({
        data: {
          name: input.name,
          slug: input.slug,
          logoUrl: input.logo_url ?? null,
          isActive: input.is_active ?? true,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_BRAND_CREATED',
      entityType: 'brand',
      entityId: created.id.toString(),
      newValues: { name: created.name, slug: created.slug },
    });

    return this.toBrandDto(created);
  }

  async updateBrand(
    rawId: string,
    rawActorId: string,
    input: UpdateBrandInput,
  ): Promise<AdminBrandDto> {
    const id = this.parseId(rawId, 'brand');
    const actorUserId = BigInt(rawActorId);

    const { existing, updated } = await this.prisma.$transaction(async (tx) => {
      const found = await tx.brand.findUnique({ where: { id } });
      if (!found) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Brand not found',
        });
      }

      if (input.name && input.name !== found.name) {
        const dupName = await tx.brand.findUnique({ where: { name: input.name } });
        if (dupName) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            code: ErrorCode.CONFLICT,
            message: `Brand name "${input.name}" already exists`,
          });
        }
      }

      if (input.slug && input.slug !== found.slug) {
        const dupSlug = await tx.brand.findUnique({ where: { slug: input.slug } });
        if (dupSlug) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            code: ErrorCode.CONFLICT,
            message: `Brand slug "${input.slug}" already exists`,
          });
        }
      }

      const saved = await tx.brand.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.logo_url !== undefined ? { logoUrl: input.logo_url } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
      });

      return { existing: found, updated: saved };
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_BRAND_UPDATED',
      entityType: 'brand',
      entityId: id.toString(),
      oldValues: { name: existing.name, slug: existing.slug, is_active: existing.isActive },
      newValues: { name: updated.name, slug: updated.slug, is_active: updated.isActive },
    });

    return this.toBrandDto(updated);
  }

  async deleteBrand(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'brand');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.$transaction(async (tx) => {
      const found = await tx.brand.findUnique({ where: { id } });
      if (!found) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Brand not found',
        });
      }

      await tx.brand.delete({ where: { id } });
      return found;
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_BRAND_DELETED',
      entityType: 'brand',
      entityId: id.toString(),
      oldValues: { name: existing.name, slug: existing.slug },
    });

    return { message: 'Brand deleted successfully' };
  }

  // ======================== ATTRIBUTES & OPTIONS ========================

  private toAttributeOptionDto(row: {
    id: bigint;
    attributeId: bigint;
    value: string;
    sortOrder: number;
    createdAt: Date;
  }): AdminAttributeOptionDto {
    return {
      id: row.id.toString(),
      attribute_id: row.attributeId.toString(),
      value: row.value,
      sort_order: row.sortOrder,
      created_at: row.createdAt.toISOString(),
    };
  }

  private toAttributeDto(row: {
    id: bigint;
    code: string;
    name: string;
    inputType: string;
    createdAt: Date;
    updatedAt: Date;
    options?: Array<{
      id: bigint;
      attributeId: bigint;
      value: string;
      sortOrder: number;
      createdAt: Date;
    }>;
    _count?: { categoryAttributes: number };
  }): AdminAttributeDto {
    return {
      id: row.id.toString(),
      code: row.code,
      name: row.name,
      input_type: row.inputType,
      options: (row.options ?? []).map((o) => this.toAttributeOptionDto(o)),
      categories_count: row._count?.categoryAttributes ?? 0,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  async listAttributes(query: TaxonomyListQuery): Promise<AdminAttributesPageDto> {
    const q = query.search?.trim();
    const where: Prisma.AttributeWhereInput = q
      ? {
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { name: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {};
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.attribute.count({ where }),
      this.prisma.attribute.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: { name: 'asc' },
        include: {
          options: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }] },
          _count: { select: { categoryAttributes: true } },
        },
      }),
    ]);
    return {
      items: rows.map((r) => this.toAttributeDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async listAttributeOptions(
    rawAttributeId: string,
    query: TaxonomyListQuery,
  ): Promise<AdminAttributeOptionsPageDto> {
    const attributeId = this.parseId(rawAttributeId, 'attribute ID');
    const attr = await this.prisma.attribute.findUnique({ where: { id: attributeId } });
    if (!attr) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Attribute not found',
      });
    }
    const q = query.search?.trim();
    const where: Prisma.AttributeOptionWhereInput = {
      attributeId,
      ...(q ? { value: { contains: q, mode: 'insensitive' } } : {}),
    };
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.attributeOption.count({ where }),
      this.prisma.attributeOption.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }],
      }),
    ]);
    return {
      items: rows.map((o) => ({
        id: o.id.toString(),
        attribute_id: o.attributeId.toString(),
        value: o.value,
        sort_order: o.sortOrder,
        created_at: o.createdAt.toISOString(),
      })),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createAttribute(
    rawActorId: string,
    input: CreateAttributeInput,
  ): Promise<AdminAttributeDto> {
    const actorUserId = BigInt(rawActorId);

    const created = await this.prisma.$transaction(async (tx) => {
      const dup = await tx.attribute.findUnique({ where: { code: input.code } });
      if (dup) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Attribute code "${input.code}" already exists`,
        });
      }

      return tx.attribute.create({
        data: {
          code: input.code,
          name: input.name,
          inputType: input.input_type ?? 'select',
        },
        include: {
          options: true,
          _count: { select: { categoryAttributes: true } },
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_ATTRIBUTE_CREATED',
      entityType: 'attribute',
      entityId: created.id.toString(),
      newValues: { code: created.code, name: created.name, input_type: created.inputType },
    });

    return this.toAttributeDto(created);
  }

  async updateAttribute(
    rawId: string,
    rawActorId: string,
    input: UpdateAttributeInput,
  ): Promise<AdminAttributeDto> {
    const id = this.parseId(rawId, 'attribute');
    const actorUserId = BigInt(rawActorId);

    const { existing, updated } = await this.prisma.$transaction(async (tx) => {
      const found = await tx.attribute.findUnique({ where: { id } });
      if (!found) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Attribute not found',
        });
      }

      const saved = await tx.attribute.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.input_type !== undefined ? { inputType: input.input_type } : {}),
        },
        include: {
          options: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }] },
          _count: { select: { categoryAttributes: true } },
        },
      });

      return { existing: found, updated: saved };
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_ATTRIBUTE_UPDATED',
      entityType: 'attribute',
      entityId: id.toString(),
      oldValues: { name: existing.name, input_type: existing.inputType },
      newValues: { name: updated.name, input_type: updated.inputType },
    });

    return this.toAttributeDto(updated);
  }

  async deleteAttribute(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'attribute');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.$transaction(async (tx) => {
      const found = await tx.attribute.findUnique({ where: { id } });
      if (!found) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Attribute not found',
        });
      }

      const mappedCategories = await tx.categoryAttribute.count({ where: { attributeId: id } });
      if (mappedCategories > 0) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Cannot delete attribute "${found.code}": it is mapped to ${mappedCategories} category(ies)`,
        });
      }

      await tx.attribute.delete({ where: { id } });
      return found;
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_ATTRIBUTE_DELETED',
      entityType: 'attribute',
      entityId: id.toString(),
      oldValues: { code: existing.code, name: existing.name },
    });

    return { message: 'Attribute deleted successfully' };
  }

  async createAttributeOption(
    rawAttributeId: string,
    rawActorId: string,
    input: CreateAttributeOptionInput,
  ): Promise<AdminAttributeOptionDto> {
    const attributeId = this.parseId(rawAttributeId, 'attribute');
    const actorUserId = BigInt(rawActorId);

    const created = await this.prisma.$transaction(async (tx) => {
      const attr = await tx.attribute.findUnique({ where: { id: attributeId } });
      if (!attr) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Attribute not found',
        });
      }

      const dup = await tx.attributeOption.findUnique({
        where: { attributeId_value: { attributeId, value: input.value } },
      });
      if (dup) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Option "${input.value}" already exists on attribute "${attr.code}"`,
        });
      }

      return tx.attributeOption.create({
        data: {
          attributeId,
          value: input.value,
          sortOrder: input.sort_order ?? 0,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_ATTRIBUTE_OPTION_CREATED',
      entityType: 'attribute_option',
      entityId: created.id.toString(),
      newValues: { attribute_id: attributeId.toString(), value: created.value },
    });

    return this.toAttributeOptionDto(created);
  }

  async updateAttributeOption(
    rawAttributeId: string,
    rawOptionId: string,
    rawActorId: string,
    input: UpdateAttributeOptionInput,
  ): Promise<AdminAttributeOptionDto> {
    const attributeId = this.parseId(rawAttributeId, 'attribute');
    const optionId = this.parseId(rawOptionId, 'attribute option');
    const actorUserId = BigInt(rawActorId);

    const { existing, updated } = await this.prisma.$transaction(async (tx) => {
      const found = await tx.attributeOption.findUnique({ where: { id: optionId } });
      if (!found || found.attributeId !== attributeId) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Attribute option not found',
        });
      }

      if (input.value && input.value !== found.value) {
        const dup = await tx.attributeOption.findUnique({
          where: { attributeId_value: { attributeId, value: input.value } },
        });
        if (dup) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            code: ErrorCode.CONFLICT,
            message: `Option "${input.value}" already exists on this attribute`,
          });
        }
      }

      const saved = await tx.attributeOption.update({
        where: { id: optionId },
        data: {
          ...(input.value !== undefined ? { value: input.value } : {}),
          ...(input.sort_order !== undefined ? { sortOrder: input.sort_order } : {}),
        },
      });

      return { existing: found, updated: saved };
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_ATTRIBUTE_OPTION_UPDATED',
      entityType: 'attribute_option',
      entityId: optionId.toString(),
      oldValues: { value: existing.value, sort_order: existing.sortOrder },
      newValues: { value: updated.value, sort_order: updated.sortOrder },
    });

    return this.toAttributeOptionDto(updated);
  }

  async deleteAttributeOption(
    rawAttributeId: string,
    rawOptionId: string,
    rawActorId: string,
  ): Promise<{ message: string }> {
    const attributeId = this.parseId(rawAttributeId, 'attribute');
    const optionId = this.parseId(rawOptionId, 'attribute option');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.$transaction(async (tx) => {
      const found = await tx.attributeOption.findUnique({ where: { id: optionId } });
      if (!found || found.attributeId !== attributeId) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Attribute option not found',
        });
      }

      await tx.attributeOption.delete({ where: { id: optionId } });
      return found;
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_ATTRIBUTE_OPTION_DELETED',
      entityType: 'attribute_option',
      entityId: optionId.toString(),
      oldValues: { attribute_id: attributeId.toString(), value: existing.value },
    });

    return { message: 'Attribute option deleted successfully' };
  }

  // ======================== CATEGORY ATTRIBUTES ========================

  async getCategoryAttributes(rawCategoryId: string): Promise<AdminCategoryAttributeDto[]> {
    const categoryId = this.parseId(rawCategoryId, 'category');
    const category = await this.prisma.category.findUnique({ where: { id: categoryId } });
    if (!category) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Category not found',
      });
    }

    const rows = await this.prisma.categoryAttribute.findMany({
      where: { categoryId },
      orderBy: [{ sortOrder: 'asc' }, { attributeId: 'asc' }],
      include: {
        attribute: { select: { code: true, name: true, inputType: true } },
      },
    });

    return rows.map((r) => ({
      category_id: r.categoryId.toString(),
      attribute_id: r.attributeId.toString(),
      attribute_code: r.attribute.code,
      attribute_name: r.attribute.name,
      input_type: r.attribute.inputType,
      is_required: r.isRequired,
      is_variant_axis: r.isVariantAxis,
      is_filterable: r.isFilterable,
      sort_order: r.sortOrder,
    }));
  }

  async putCategoryAttributes(
    rawCategoryId: string,
    rawActorId: string,
    input: PutCategoryAttributesInput,
  ): Promise<AdminCategoryAttributeDto[]> {
    const categoryId = this.parseId(rawCategoryId, 'category');
    const actorUserId = BigInt(rawActorId);

    const rows = await this.prisma.$transaction(async (tx) => {
      const category = await tx.category.findUnique({ where: { id: categoryId } });
      if (!category) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Category not found',
        });
      }

      const uniqueIds = Array.from(new Set(input.items.map((i) => BigInt(i.attribute_id))));
      if (uniqueIds.length > 0) {
        const foundAttrs = await tx.attribute.findMany({
          where: { id: { in: uniqueIds } },
          select: { id: true },
        });
        if (foundAttrs.length !== uniqueIds.length) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: 'One or more attribute_id values do not exist',
          });
        }
      }

      await tx.categoryAttribute.deleteMany({ where: { categoryId } });

      const deduped = new Map<string, (typeof input.items)[number]>();
      for (const item of input.items) {
        deduped.set(item.attribute_id, item);
      }

      for (const item of deduped.values()) {
        await tx.categoryAttribute.create({
          data: {
            categoryId,
            attributeId: BigInt(item.attribute_id),
            isRequired: item.is_required ?? false,
            isVariantAxis: item.is_variant_axis ?? false,
            isFilterable: item.is_filterable ?? false,
            sortOrder: item.sort_order ?? 0,
          },
        });
      }

      return tx.categoryAttribute.findMany({
        where: { categoryId },
        orderBy: [{ sortOrder: 'asc' }, { attributeId: 'asc' }],
        include: {
          attribute: { select: { code: true, name: true, inputType: true } },
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_CATEGORY_ATTRIBUTES_UPDATED',
      entityType: 'category',
      entityId: categoryId.toString(),
      newValues: { attribute_ids: rows.map((r) => r.attributeId.toString()) },
    });

    return rows.map((r) => ({
      category_id: r.categoryId.toString(),
      attribute_id: r.attributeId.toString(),
      attribute_code: r.attribute.code,
      attribute_name: r.attribute.name,
      input_type: r.attribute.inputType,
      is_required: r.isRequired,
      is_variant_axis: r.isVariantAxis,
      is_filterable: r.isFilterable,
      sort_order: r.sortOrder,
    }));
  }

  // ======================== TAXONOMY IMAGE UPLOADS ========================

  private async storeTaxonomyImage(
    kind: 'categories' | 'brands',
    rawId: string,
    file: UploadedDocumentFile | undefined,
    maxDim: number,
  ): Promise<{ storageKey: string; publicUrl: string }> {
    if (!this.storage) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Image storage service is unavailable',
      });
    }

    const validated = await prepareUploadedImage(file, GLOBAL_IMAGE_MAX_FILE_BYTES, {
      maxWidth: maxDim,
      maxHeight: maxDim,
      quality: 82,
    });
    const fileName = `${randomUUID()}${validated.extension}`;
    const storageKey = `taxonomy/${kind}/${rawId}/${fileName}`;
    const apiPrefix = this.config?.apiPrefix ?? 'api/v1';
    const publicUrl = `/${apiPrefix}/catalog/images/${kind}/${rawId}/${fileName}`;

    await this.storage.putObject(storageKey, validated.buffer);
    return { storageKey, publicUrl };
  }

  private async deleteManagedTaxonomyImage(
    kind: 'categories' | 'brands',
    imageUrl: string | null | undefined,
    keepStorageKey?: string,
  ): Promise<void> {
    if (!imageUrl || !this.storage) return;
    const apiPrefix = this.config?.apiPrefix ?? 'api/v1';
    const expectedPrefix = `/${apiPrefix}/catalog/images/${kind}/`;
    if (!imageUrl.startsWith(expectedPrefix)) return;

    const suffix = imageUrl.slice(expectedPrefix.length);
    const parts = suffix.split('/');
    if (parts.length !== 2) return;
    const [entityId, fileName] = parts;
    if (!/^\d+$/.test(entityId) || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(fileName)) return;

    const storageKey = `taxonomy/${kind}/${entityId}/${fileName}`;
    if (keepStorageKey && storageKey === keepStorageKey) return;
    await this.storage.deleteObject(storageKey).catch(() => undefined);
  }

  async uploadCategoryImage(
    rawId: string,
    rawActorId: string,
    file: UploadedDocumentFile | undefined,
  ): Promise<AdminCategoryDto> {
    const id = this.parseId(rawId, 'category');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Category not found',
      });
    }

    const { storageKey, publicUrl } = await this.storeTaxonomyImage('categories', rawId, file, 800);
    let updated;
    try {
      updated = await this.prisma.category.update({
        where: { id },
        data: { imageUrl: publicUrl },
        include: {
          parent: { select: { name: true } },
          _count: { select: { children: true, categoryAttributes: true } },
        },
      });
    } catch (error) {
      await this.storage?.deleteObject(storageKey).catch(() => undefined);
      throw error;
    }

    await this.deleteManagedTaxonomyImage('categories', existing.imageUrl, storageKey);
    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_CATEGORY_IMAGE_UPDATED',
      entityType: 'category',
      entityId: id.toString(),
      oldValues: { image_url: existing.imageUrl },
      newValues: { image_url: updated.imageUrl },
    });

    return this.toCategoryDto(updated);
  }

  async deleteCategoryImage(rawId: string, rawActorId: string): Promise<AdminCategoryDto> {
    const id = this.parseId(rawId, 'category');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Category not found',
      });
    }

    const updated = await this.prisma.category.update({
      where: { id },
      data: { imageUrl: null },
      include: {
        parent: { select: { name: true } },
        _count: { select: { children: true, categoryAttributes: true } },
      },
    });

    await this.deleteManagedTaxonomyImage('categories', existing.imageUrl);
    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_CATEGORY_IMAGE_DELETED',
      entityType: 'category',
      entityId: id.toString(),
      oldValues: { image_url: existing.imageUrl },
    });

    return this.toCategoryDto(updated);
  }

  async uploadBrandLogo(
    rawId: string,
    rawActorId: string,
    file: UploadedDocumentFile | undefined,
  ): Promise<AdminBrandDto> {
    const id = this.parseId(rawId, 'brand');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.brand.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Brand not found',
      });
    }

    const { storageKey, publicUrl } = await this.storeTaxonomyImage('brands', rawId, file, 512);
    let updated;
    try {
      updated = await this.prisma.brand.update({
        where: { id },
        data: { logoUrl: publicUrl },
      });
    } catch (error) {
      await this.storage?.deleteObject(storageKey).catch(() => undefined);
      throw error;
    }

    await this.deleteManagedTaxonomyImage('brands', existing.logoUrl, storageKey);
    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_BRAND_LOGO_UPDATED',
      entityType: 'brand',
      entityId: id.toString(),
      oldValues: { logo_url: existing.logoUrl },
      newValues: { logo_url: updated.logoUrl },
    });

    return this.toBrandDto(updated);
  }

  async deleteBrandLogo(rawId: string, rawActorId: string): Promise<AdminBrandDto> {
    const id = this.parseId(rawId, 'brand');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.brand.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Brand not found',
      });
    }

    const updated = await this.prisma.brand.update({
      where: { id },
      data: { logoUrl: null },
    });

    await this.deleteManagedTaxonomyImage('brands', existing.logoUrl);
    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_BRAND_LOGO_DELETED',
      entityType: 'brand',
      entityId: id.toString(),
      oldValues: { logo_url: existing.logoUrl },
    });

    return this.toBrandDto(updated);
  }

  async getTaxonomyImageFile(
    kind: string,
    rawId: string,
    fileName: string,
  ): Promise<{ stream: Readable; mimeType: string }> {
    if (!this.storage) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Image storage service is unavailable',
      });
    }

    if (kind !== 'categories' && kind !== 'brands' && kind !== 'products') {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Image not found',
      });
    }

    const idLabel = kind === 'categories' ? 'category' : kind === 'brands' ? 'brand' : 'product';
    this.parseId(rawId, idLabel);
    const match = /^[0-9a-f-]{36}\.(jpg|png|webp)$/.exec(fileName);
    if (!match) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid image file name',
      });
    }

    const mimeType =
      match[1] === 'png' ? 'image/png' : match[1] === 'webp' ? 'image/webp' : 'image/jpeg';
    if (kind === 'products') {
      try {
        const stream = await this.storage.getObjectStream(`catalog/products/${rawId}/${fileName}`);
        return { stream, mimeType };
      } catch {
        const stream = await this.storage.getObjectStream(`catalog/product/${rawId}/${fileName}`);
        return { stream, mimeType };
      }
    }
    const stream = await this.storage.getObjectStream(`taxonomy/${kind}/${rawId}/${fileName}`);
    return { stream, mimeType };
  }
}

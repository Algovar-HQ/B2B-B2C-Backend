import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import {
  type Attribute,
  type Brand,
  type Category,
  Prisma,
  type TaxCategory,
  type Unit,
} from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { parseNumericId } from '../../common/utils/invitation.util';
import { buildPaginationMeta } from '../../common/validation/query.schema';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  type AssignCategoryAttributesInput,
  type AttributeDto,
  type AttributeOptionDto,
  type BrandDto,
  type CategoryAttributeDto,
  type CategoryDto,
  type CreateAttributeInput,
  type CreateAttributeOptionInput,
  type CreateBrandInput,
  type CreateCategoryInput,
  type CreateTaxCategoryInput,
  type CreateUnitInput,
  type ListBrandsQuery,
  type ListCategoriesQuery,
  type PaginatedBrandsResponseDto,
  type TaxCategoryDto,
  type UnitDto,
  type UpdateBrandInput,
  type UpdateCategoryInput,
} from './dto/taxonomy.dto';

@Injectable()
export class TaxonomyService {
  private readonly logger = new Logger(TaxonomyService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  async listCategories(query: ListCategoriesQuery): Promise<CategoryDto[]> {
    const rows = await this.prisma.category.findMany({
      where: query.include_inactive ? undefined : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    const mapped = rows.map((row) => this.toCategoryDto(row));
    if (query.format === 'flat') {
      return mapped;
    }

    const byId = new Map<string, CategoryDto>();
    const roots: CategoryDto[] = [];

    for (const item of mapped) {
      byId.set(item.id, { ...item, children: [] });
    }

    for (const item of mapped) {
      const node = byId.get(item.id)!;
      if (item.parent_id && byId.has(item.parent_id)) {
        byId.get(item.parent_id)!.children!.push(node);
      } else {
        roots.push(node);
      }
    }

    return roots;
  }

  async getCategoryBySlug(slug: string): Promise<CategoryDto> {
    const normalizedSlug = slug.trim().toLowerCase();
    const category = await this.prisma.category.findUnique({
      where: { slug: normalizedSlug },
      include: {
        children: {
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        },
        categoryAttributes: {
          orderBy: { sortOrder: 'asc' },
          include: {
            attribute: {
              include: {
                options: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }] },
              },
            },
          },
        },
      },
    });

    if (!category || !category.isActive) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Category not found',
      });
    }

    return {
      ...this.toCategoryDto(category),
      children: category.children.map((c) => this.toCategoryDto(c)),
      attributes: category.categoryAttributes.map((ca) => this.toCategoryAttributeDto(ca)),
    };
  }

  async createCategory(rawAdminId: string, input: CreateCategoryInput): Promise<CategoryDto> {
    const adminId = parseNumericId(rawAdminId, 'user ID');
    const slug = input.slug ?? this.slugify(input.name);
    const parentId = input.parent_id ? parseNumericId(input.parent_id, 'parent_id') : null;

    if (parentId !== null) {
      const parent = await this.prisma.category.findUnique({
        where: { id: parentId },
        select: { id: true },
      });
      if (!parent) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Parent category does not exist',
        });
      }
    }

    let created: Category;
    try {
      created = await this.prisma.category.create({
        data: {
          name: input.name,
          slug,
          parentId,
          sortOrder: input.sort_order,
          isActive: input.is_active,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Category slug "${slug}" already exists`,
        });
      }
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: adminId,
      action: 'CATEGORY_CREATED',
      entityType: 'category',
      entityId: created.id.toString(),
      newValues: { name: created.name, slug: created.slug },
    });

    this.logger.log(`Created category ${created.id.toString()} (${created.slug})`);
    return this.toCategoryDto(created);
  }

  async updateCategory(
    rawCategoryId: string,
    rawAdminId: string,
    input: UpdateCategoryInput,
  ): Promise<CategoryDto> {
    const categoryId = parseNumericId(rawCategoryId, 'category ID');
    const adminId = parseNumericId(rawAdminId, 'user ID');

    const existing = await this.prisma.category.findUnique({
      where: { id: categoryId },
    });

    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Category not found',
      });
    }

    let nextParentId: bigint | null | undefined;
    if (input.parent_id !== undefined) {
      nextParentId = input.parent_id ? parseNumericId(input.parent_id, 'parent_id') : null;
      if (nextParentId !== null) {
        if (nextParentId === categoryId) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: 'Category cannot be its own parent',
          });
        }
        await this.assertNoCategoryCycle(categoryId, nextParentId);
      }
    }

    let updated: Category;
    try {
      updated = await this.prisma.category.update({
        where: { id: categoryId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(nextParentId !== undefined ? { parentId: nextParentId } : {}),
          ...(input.sort_order !== undefined ? { sortOrder: input.sort_order } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'Category slug already exists',
        });
      }
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: adminId,
      action: 'CATEGORY_UPDATED',
      entityType: 'category',
      entityId: rawCategoryId,
    });

    return this.toCategoryDto(updated);
  }

  async assignCategoryAttributes(
    rawCategoryId: string,
    rawAdminId: string,
    input: AssignCategoryAttributesInput,
  ): Promise<CategoryAttributeDto[]> {
    const categoryId = parseNumericId(rawCategoryId, 'category ID');
    const adminId = parseNumericId(rawAdminId, 'user ID');

    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
      select: { id: true },
    });
    if (!category) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Category not found',
      });
    }

    const attrIds = Array.from(
      new Set(input.attributes.map((a) => parseNumericId(a.attribute_id, 'attribute_id'))),
    );

    if (attrIds.length !== input.attributes.length) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Duplicate attribute_id entries are not allowed',
      });
    }

    if (attrIds.length > 0) {
      const existingAttrs = await this.prisma.attribute.findMany({
        where: { id: { in: attrIds } },
        select: { id: true },
      });
      if (existingAttrs.length !== attrIds.length) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'One or more attribute_id values do not exist',
        });
      }
    }

    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.categoryAttribute.deleteMany({ where: { categoryId } });
      if (input.attributes.length > 0) {
        await tx.categoryAttribute.createMany({
          data: input.attributes.map((item) => ({
            categoryId,
            attributeId: parseNumericId(item.attribute_id, 'attribute_id'),
            isRequired: item.is_required,
            isVariantAxis: item.is_variant_axis,
            isFilterable: item.is_filterable,
            sortOrder: item.sort_order,
          })),
        });
      }

      return tx.categoryAttribute.findMany({
        where: { categoryId },
        orderBy: { sortOrder: 'asc' },
        include: {
          attribute: {
            include: { options: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }] } },
          },
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: adminId,
      action: 'CATEGORY_ATTRIBUTES_UPDATED',
      entityType: 'category',
      entityId: rawCategoryId,
      newValues: { attribute_count: saved.length },
    });

    return saved.map((ca) => this.toCategoryAttributeDto(ca));
  }

  async listBrands(query: ListBrandsQuery): Promise<PaginatedBrandsResponseDto> {
    const { page, limit, search, include_inactive: includeInactive } = query;
    const skip = (page - 1) * limit;

    const conditions: Prisma.BrandWhereInput[] = [];
    if (!includeInactive) {
      conditions.push({ isActive: true });
    }
    if (search) {
      conditions.push({
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { slug: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    const where: Prisma.BrandWhereInput =
      conditions.length === 0 ? {} : conditions.length === 1 ? conditions[0] : { AND: conditions };

    const [brands, total] = await this.prisma.$transaction([
      this.prisma.brand.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: 'asc' },
      }),
      this.prisma.brand.count({ where }),
    ]);

    return {
      items: brands.map((b) => this.toBrandDto(b)),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async createBrand(rawAdminId: string, input: CreateBrandInput): Promise<BrandDto> {
    const adminId = parseNumericId(rawAdminId, 'user ID');
    const slug = input.slug ?? this.slugify(input.name);

    let created: Brand;
    try {
      created = await this.prisma.brand.create({
        data: {
          name: input.name,
          slug,
          logoUrl: input.logo_url ?? null,
          isActive: input.is_active,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'Brand name or slug already exists',
        });
      }
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: adminId,
      action: 'BRAND_CREATED',
      entityType: 'brand',
      entityId: created.id.toString(),
      newValues: { name: created.name, slug: created.slug },
    });

    return this.toBrandDto(created);
  }

  async updateBrand(
    rawBrandId: string,
    rawAdminId: string,
    input: UpdateBrandInput,
  ): Promise<BrandDto> {
    const brandId = parseNumericId(rawBrandId, 'brand ID');
    const adminId = parseNumericId(rawAdminId, 'user ID');

    const existing = await this.prisma.brand.findUnique({ where: { id: brandId } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Brand not found',
      });
    }

    let updated: Brand;
    try {
      updated = await this.prisma.brand.update({
        where: { id: brandId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.logo_url !== undefined ? { logoUrl: input.logo_url } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'Brand name or slug already exists',
        });
      }
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: adminId,
      action: 'BRAND_UPDATED',
      entityType: 'brand',
      entityId: rawBrandId,
    });

    return this.toBrandDto(updated);
  }

  async listAttributes(): Promise<AttributeDto[]> {
    const rows = await this.prisma.attribute.findMany({
      orderBy: { name: 'asc' },
      include: { options: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }] } },
    });

    return rows.map((row) => this.toAttributeDto(row));
  }

  async createAttribute(rawAdminId: string, input: CreateAttributeInput): Promise<AttributeDto> {
    const adminId = parseNumericId(rawAdminId, 'user ID');
    const uniqueOptions = input.options ? Array.from(new Set(input.options)) : [];

    let created: Prisma.AttributeGetPayload<{ include: { options: true } }>;
    try {
      created = await this.prisma.attribute.create({
        data: {
          code: input.code,
          name: input.name,
          inputType: input.input_type,
          ...(uniqueOptions.length > 0
            ? {
                options: {
                  create: uniqueOptions.map((value, idx) => ({ value, sortOrder: idx })),
                },
              }
            : {}),
        },
        include: { options: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }] } },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Attribute code "${input.code}" already exists`,
        });
      }
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: adminId,
      action: 'ATTRIBUTE_CREATED',
      entityType: 'attribute',
      entityId: created.id.toString(),
      newValues: { code: created.code },
    });

    return this.toAttributeDto(created);
  }

  async addAttributeOption(
    rawAttributeId: string,
    rawAdminId: string,
    input: CreateAttributeOptionInput,
  ): Promise<AttributeOptionDto> {
    const attributeId = parseNumericId(rawAttributeId, 'attribute ID');
    const adminId = parseNumericId(rawAdminId, 'user ID');

    const attr = await this.prisma.attribute.findUnique({
      where: { id: attributeId },
      select: { id: true },
    });
    if (!attr) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Attribute not found',
      });
    }

    let created;
    try {
      created = await this.prisma.attributeOption.create({
        data: {
          attributeId,
          value: input.value,
          sortOrder: input.sort_order,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Option "${input.value}" already exists for this attribute`,
        });
      }
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: adminId,
      action: 'ATTRIBUTE_OPTION_CREATED',
      entityType: 'attribute',
      entityId: rawAttributeId,
      newValues: { value: created.value },
    });

    return {
      id: created.id.toString(),
      value: created.value,
      sort_order: created.sortOrder,
    };
  }

  async listUnits(includeInactive = false): Promise<UnitDto[]> {
    const rows = await this.prisma.unit.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: { code: 'asc' },
    });
    return rows.map((u) => this.toUnitDto(u));
  }

  async createUnit(rawAdminId: string, input: CreateUnitInput): Promise<UnitDto> {
    const adminId = parseNumericId(rawAdminId, 'user ID');

    let created: Unit;
    try {
      created = await this.prisma.unit.create({
        data: {
          code: input.code,
          name: input.name,
          allowsFraction: input.allows_fraction,
          isActive: input.is_active,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Unit "${input.code}" already exists`,
        });
      }
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: adminId,
      action: 'UNIT_CREATED',
      entityType: 'unit',
      entityId: created.code,
    });

    return this.toUnitDto(created);
  }

  async listTaxCategories(includeInactive = false): Promise<TaxCategoryDto[]> {
    const rows = await this.prisma.taxCategory.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: { code: 'asc' },
    });
    return rows.map((tc) => this.toTaxCategoryDto(tc));
  }

  async createTaxCategory(
    rawAdminId: string,
    input: CreateTaxCategoryInput,
  ): Promise<TaxCategoryDto> {
    const adminId = parseNumericId(rawAdminId, 'user ID');

    let created: TaxCategory;
    try {
      created = await this.prisma.taxCategory.create({
        data: {
          code: input.code,
          name: input.name,
          isActive: input.is_active,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Tax category "${input.code}" already exists`,
        });
      }
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: adminId,
      action: 'TAX_CATEGORY_CREATED',
      entityType: 'tax_category',
      entityId: created.id.toString(),
      newValues: { code: created.code },
    });

    return this.toTaxCategoryDto(created);
  }

  private async assertNoCategoryCycle(
    categoryId: bigint,
    candidateParentId: bigint,
  ): Promise<void> {
    let cursorId: bigint | null = candidateParentId;
    const visited = new Set<bigint>([categoryId]);

    while (cursorId !== null) {
      if (visited.has(cursorId)) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Circular category hierarchy is not allowed',
        });
      }
      visited.add(cursorId);

      const parent: { id: bigint; parentId: bigint | null } | null =
        await this.prisma.category.findUnique({
          where: { id: cursorId },
          select: { id: true, parentId: true },
        });

      if (!parent) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Parent category does not exist',
        });
      }
      cursorId = parent.parentId;
    }
  }

  private slugify(text: string): string {
    const normalized = text
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return normalized || `item-${Date.now()}`;
  }

  private toCategoryDto(category: Category): CategoryDto {
    return {
      id: category.id.toString(),
      parent_id: category.parentId ? category.parentId.toString() : null,
      name: category.name,
      slug: category.slug,
      sort_order: category.sortOrder,
      is_active: category.isActive,
    };
  }

  private toCategoryAttributeDto(
    ca: Prisma.CategoryAttributeGetPayload<{
      include: { attribute: { include: { options: true } } };
    }>,
  ): CategoryAttributeDto {
    return {
      attribute_id: ca.attributeId.toString(),
      code: ca.attribute.code,
      name: ca.attribute.name,
      input_type: ca.attribute.inputType,
      is_required: ca.isRequired,
      is_variant_axis: ca.isVariantAxis,
      is_filterable: ca.isFilterable,
      sort_order: ca.sortOrder,
      options: ca.attribute.options.map((opt) => ({
        id: opt.id.toString(),
        value: opt.value,
        sort_order: opt.sortOrder,
      })),
    };
  }

  private toBrandDto(brand: Brand): BrandDto {
    return {
      id: brand.id.toString(),
      name: brand.name,
      slug: brand.slug,
      logo_url: brand.logoUrl,
      is_active: brand.isActive,
    };
  }

  private toAttributeDto(
    attr: Attribute & { options: Array<{ id: bigint; value: string; sortOrder: number }> },
  ): AttributeDto {
    return {
      id: attr.id.toString(),
      code: attr.code,
      name: attr.name,
      input_type: attr.inputType,
      options: attr.options.map((opt) => ({
        id: opt.id.toString(),
        value: opt.value,
        sort_order: opt.sortOrder,
      })),
    };
  }

  private toUnitDto(unit: Unit): UnitDto {
    return {
      code: unit.code,
      name: unit.name,
      allows_fraction: unit.allowsFraction,
      is_active: unit.isActive,
    };
  }

  private toTaxCategoryDto(tc: TaxCategory): TaxCategoryDto {
    return {
      id: tc.id.toString(),
      code: tc.code,
      name: tc.name,
      is_active: tc.isActive,
    };
  }
}

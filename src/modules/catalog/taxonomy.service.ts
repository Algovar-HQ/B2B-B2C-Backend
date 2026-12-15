import { HttpStatus, Injectable } from '@nestjs/common';
import { type Brand, type Category, Prisma, type TaxCategory, type Unit } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { buildPaginationMeta } from '../../common/validation/query.schema';
import { PrismaService } from '../../database/prisma.service';
import {
  type BrandDto,
  type CategoryAttributeDto,
  type CategoryDto,
  type ListBrandsQuery,
  type ListCategoriesQuery,
  type PaginatedBrandsResponseDto,
  type TaxCategoryDto,
  type UnitDto,
} from './dto/taxonomy.dto';

@Injectable()
export class TaxonomyService {
  constructor(private readonly prisma: PrismaService) {}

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

  async listUnits(): Promise<UnitDto[]> {
    const rows = await this.prisma.unit.findMany({
      orderBy: { code: 'asc' },
    });
    return rows.map((u) => this.toUnitDto(u));
  }

  async listTaxCategories(): Promise<TaxCategoryDto[]> {
    const rows = await this.prisma.taxCategory.findMany({
      orderBy: { code: 'asc' },
    });
    return rows.map((tc) => this.toTaxCategoryDto(tc));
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

  private toUnitDto(unit: Unit): UnitDto {
    return {
      code: unit.code,
      name: unit.name,
      allows_fraction: unit.allowsFraction,
      is_active: true,
    };
  }

  private toTaxCategoryDto(tc: TaxCategory): TaxCategoryDto {
    return {
      id: tc.id.toString(),
      code: tc.code,
      name: tc.name,
      is_active: true,
    };
  }
}

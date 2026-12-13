import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

const idStringSchema = z.string().trim().regex(/^\d+$/, 'ID must be a positive integer string');

const nonNegativeQtySchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,3})?$/.test(v), {
    message: 'Quantity must be a non-negative decimal with up to 3 fractional digits',
  });

const positiveQtySchema = nonNegativeQtySchema.refine((v) => Number(v) > 0, {
  message: 'Quantity must be greater than zero',
});

const signedQtySchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^-?\d+(\.\d{1,3})?$/.test(v), {
    message: 'Delta must be a decimal with up to 3 fractional digits',
  });

const costDecimalSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v), {
    message: 'unit_cost must be a non-negative decimal with up to 4 fractional digits',
  });

const fxRateSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,10})?$/.test(v) && Number(v) > 0, {
    message: 'exchange_rate must be a positive decimal with up to 10 fractional digits',
  });

export const poStatusEnum = z.enum([
  'draft',
  'ordered',
  'partially_received',
  'received',
  'cancelled',
]);

export const listInventoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  warehouse_id: z.preprocess(emptyToUndefined, idStringSchema.optional()),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  low_stock: z.preprocess((val) => {
    if (val === 'true' || val === true) return true;
    if (val === 'false' || val === false) return false;
    return undefined;
  }, z.boolean().optional()),
});
export type ListInventoryQuery = z.infer<typeof listInventoryQuerySchema>;

export const updateInventoryLevelSchema = z.object({
  reorder_point: z.preprocess((val) => {
    if (val === null || (typeof val === 'string' && val.trim() === '')) return null;
    return val;
  }, nonNegativeQtySchema.nullable()),
});
export type UpdateInventoryLevelInput = z.infer<typeof updateInventoryLevelSchema>;

export const createStockAdjustmentSchema = z
  .object({
    warehouse_id: idStringSchema,
    listing_variant_id: idStringSchema,
    on_hand_delta: signedQtySchema.default('0'),
    reserved_delta: signedQtySchema.default('0'),
    reason: z.string().trim().min(2).max(500),
  })
  .superRefine((data, ctx) => {
    if (Number(data.on_hand_delta) === 0 && Number(data.reserved_delta) === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['on_hand_delta'],
        message: 'At least one of on_hand_delta or reserved_delta must be non-zero',
      });
    }
  });
export type CreateStockAdjustmentInput = z.infer<typeof createStockAdjustmentSchema>;

export const listSupplierPosQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  status: z.preprocess(emptyToUndefined, poStatusEnum.optional()),
});
export type ListSupplierPosQuery = z.infer<typeof listSupplierPosQuerySchema>;

export const createSupplierPoSchema = z.object({
  supplier_id: idStringSchema,
  warehouse_id: idStringSchema,
  currency_code: z.string().trim().toUpperCase().length(3),
  base_currency_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(3).optional(),
  ),
  exchange_rate: z.preprocess(emptyToUndefined, fxRateSchema.optional()),
  expected_on: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'expected_on must be YYYY-MM-DD')
      .nullable()
      .optional(),
  ),
  supplier_invoice_number: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(120).nullable().optional(),
  ),
  notes: z.preprocess(emptyToUndefined, z.string().trim().max(2000).nullable().optional()),
  status: z.enum(['draft', 'ordered']).default('ordered'),
  items: z
    .array(
      z.object({
        listing_variant_id: idStringSchema,
        quantity: positiveQtySchema,
        unit_cost: costDecimalSchema,
      }),
    )
    .min(1)
    .max(200),
});
export type CreateSupplierPoInput = z.infer<typeof createSupplierPoSchema>;

export const updateSupplierPoSchema = z.object({
  status: poStatusEnum.optional(),
  expected_on: z.preprocess(
    (val) => {
      if (val === null || (typeof val === 'string' && val.trim() === '')) return null;
      return val;
    },
    z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
  ),
  supplier_invoice_number: z.preprocess((val) => {
    if (val === null || (typeof val === 'string' && val.trim() === '')) return null;
    return val;
  }, z.string().trim().max(120).nullable().optional()),
  notes: z.preprocess((val) => {
    if (val === null || (typeof val === 'string' && val.trim() === '')) return null;
    return val;
  }, z.string().trim().max(2000).nullable().optional()),
});
export type UpdateSupplierPoInput = z.infer<typeof updateSupplierPoSchema>;

export const listGoodsReceiptsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  supplier_purchase_order_id: z.preprocess(emptyToUndefined, idStringSchema.optional()),
});
export type ListGoodsReceiptsQuery = z.infer<typeof listGoodsReceiptsQuerySchema>;

export const createGoodsReceiptSchema = z.object({
  supplier_purchase_order_id: idStringSchema,
  notes: z.preprocess(emptyToUndefined, z.string().trim().max(2000).nullable().optional()),
  items: z
    .array(
      z
        .object({
          supplier_purchase_order_item_id: idStringSchema,
          received_qty: nonNegativeQtySchema,
          accepted_qty: nonNegativeQtySchema,
          rejected_qty: nonNegativeQtySchema.default('0'),
          note: z.preprocess(emptyToUndefined, z.string().trim().max(500).nullable().optional()),
        })
        .superRefine((item, ctx) => {
          const sum = Number(item.accepted_qty) + Number(item.rejected_qty);
          if (Math.abs(sum - Number(item.received_qty)) > 0.0001) {
            ctx.addIssue({
              code: 'custom',
              path: ['received_qty'],
              message: 'received_qty must equal accepted_qty + rejected_qty',
            });
          }
        }),
    )
    .min(1)
    .max(200),
});
export type CreateGoodsReceiptInput = z.infer<typeof createGoodsReceiptSchema>;

export const listStockMovementsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  warehouse_id: z.preprocess(emptyToUndefined, idStringSchema.optional()),
  listing_variant_id: z.preprocess(emptyToUndefined, idStringSchema.optional()),
});
export type ListStockMovementsQuery = z.infer<typeof listStockMovementsQuerySchema>;

// Swagger DTOs
export class UpdateInventoryLevelDto {
  @ApiPropertyOptional({ nullable: true, example: '15' })
  reorder_point!: string | null;
}

export class CreateStockAdjustmentDto {
  @ApiProperty({ example: '1' })
  warehouse_id!: string;

  @ApiProperty({ example: '10' })
  listing_variant_id!: string;

  @ApiPropertyOptional({ example: '25' })
  on_hand_delta?: string;

  @ApiPropertyOptional({ example: '0' })
  reserved_delta?: string;

  @ApiProperty({ example: 'Cycle count adjustment' })
  reason!: string;
}

export class CreateSupplierPoDto {
  @ApiProperty({ example: '1' })
  supplier_id!: string;

  @ApiProperty({ example: '1' })
  warehouse_id!: string;

  @ApiProperty({ example: 'USD' })
  currency_code!: string;

  @ApiPropertyOptional({ example: 'USD' })
  base_currency_code?: string;

  @ApiPropertyOptional({ example: '1' })
  exchange_rate?: string;

  @ApiPropertyOptional({ nullable: true, example: '2026-12-25' })
  expected_on?: string | null;

  @ApiPropertyOptional({ nullable: true })
  supplier_invoice_number?: string | null;

  @ApiPropertyOptional({ nullable: true })
  notes?: string | null;

  @ApiPropertyOptional({ enum: ['draft', 'ordered'], default: 'ordered' })
  status?: 'draft' | 'ordered';

  @ApiProperty({ type: 'array' })
  items!: Array<{ listing_variant_id: string; quantity: string; unit_cost: string }>;
}

export class UpdateSupplierPoDto {
  @ApiPropertyOptional({
    enum: ['draft', 'ordered', 'partially_received', 'received', 'cancelled'],
  })
  status?: 'draft' | 'ordered' | 'partially_received' | 'received' | 'cancelled';

  @ApiPropertyOptional({ nullable: true })
  expected_on?: string | null;

  @ApiPropertyOptional({ nullable: true })
  supplier_invoice_number?: string | null;

  @ApiPropertyOptional({ nullable: true })
  notes?: string | null;
}

export class CreateGoodsReceiptDto {
  @ApiProperty({ example: '1' })
  supplier_purchase_order_id!: string;

  @ApiPropertyOptional({ nullable: true })
  notes?: string | null;

  @ApiProperty({ type: 'array' })
  items!: Array<{
    supplier_purchase_order_item_id: string;
    received_qty: string;
    accepted_qty: string;
    rejected_qty?: string;
    note?: string | null;
  }>;
}

export class InventoryLevelResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() seller_id!: string;
  @ApiProperty() warehouse_id!: string;
  @ApiProperty() warehouse_name!: string;
  @ApiProperty() warehouse_code!: string;
  @ApiProperty() listing_variant_id!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() product_name!: string;
  @ApiProperty() variant_name!: string;
  @ApiProperty() unit_code!: string;
  @ApiProperty() on_hand!: string;
  @ApiProperty() reserved!: string;
  @ApiProperty() available!: string;
  @ApiPropertyOptional({ nullable: true }) reorder_point!: string | null;
  @ApiProperty() is_low_stock!: boolean;
  @ApiProperty() updated_at!: string;
}

export class PaginatedInventoryLevelsDto {
  @ApiProperty({ type: [InventoryLevelResponseDto] }) data!: InventoryLevelResponseDto[];
  @ApiProperty() meta!: { page: number; limit: number; total: number; total_pages: number };
}

export class SupplierPoItemResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() listing_variant_id!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() product_name!: string;
  @ApiProperty() variant_name!: string;
  @ApiProperty() unit_code!: string;
  @ApiProperty() currency_code!: string;
  @ApiProperty() quantity!: string;
  @ApiProperty() received_accepted_qty!: string;
  @ApiProperty() unit_cost!: string;
  @ApiProperty() line_total!: string;
}

export class SupplierPoResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() seller_id!: string;
  @ApiProperty() po_number!: string;
  @ApiProperty() status!: string;
  @ApiProperty() supplier_id!: string;
  @ApiProperty() supplier_name!: string;
  @ApiProperty() warehouse_id!: string;
  @ApiProperty() warehouse_name!: string;
  @ApiProperty() currency_code!: string;
  @ApiProperty() total!: string;
  @ApiProperty() base_currency_code!: string;
  @ApiProperty() exchange_rate!: string;
  @ApiProperty() base_total!: string;
  @ApiPropertyOptional({ nullable: true }) expected_on!: string | null;
  @ApiPropertyOptional({ nullable: true }) supplier_invoice_number!: string | null;
  @ApiPropertyOptional({ nullable: true }) notes!: string | null;
  @ApiProperty() items_count!: number;
  @ApiProperty() receipts_count!: number;
  @ApiProperty({ type: [SupplierPoItemResponseDto] }) items!: SupplierPoItemResponseDto[];
  @ApiProperty() created_at!: string;
  @ApiProperty() updated_at!: string;
}

export class PaginatedSupplierPosDto {
  @ApiProperty({ type: [SupplierPoResponseDto] }) data!: SupplierPoResponseDto[];
  @ApiProperty() meta!: { page: number; limit: number; total: number; total_pages: number };
}

export class GoodsReceiptItemResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() supplier_purchase_order_item_id!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() product_name!: string;
  @ApiProperty() variant_name!: string;
  @ApiProperty() received_qty!: string;
  @ApiProperty() accepted_qty!: string;
  @ApiProperty() rejected_qty!: string;
  @ApiPropertyOptional({ nullable: true }) note!: string | null;
}

export class GoodsReceiptResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() seller_id!: string;
  @ApiProperty() supplier_purchase_order_id!: string;
  @ApiProperty() po_number!: string;
  @ApiProperty() warehouse_name!: string;
  @ApiProperty() supplier_name!: string;
  @ApiProperty() grn_number!: string;
  @ApiProperty() received_at!: string;
  @ApiPropertyOptional({ nullable: true }) notes!: string | null;
  @ApiProperty({ type: [GoodsReceiptItemResponseDto] }) items!: GoodsReceiptItemResponseDto[];
  @ApiProperty() created_at!: string;
}

export class PaginatedGoodsReceiptsDto {
  @ApiProperty({ type: [GoodsReceiptResponseDto] }) data!: GoodsReceiptResponseDto[];
  @ApiProperty() meta!: { page: number; limit: number; total: number; total_pages: number };
}

export class StockMovementResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() seller_id!: string;
  @ApiProperty() warehouse_id!: string;
  @ApiProperty() warehouse_name!: string;
  @ApiProperty() listing_variant_id!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() product_name!: string;
  @ApiProperty() variant_name!: string;
  @ApiProperty() on_hand_delta!: string;
  @ApiProperty() reserved_delta!: string;
  @ApiPropertyOptional({ nullable: true }) goods_receipt_item_id!: string | null;
  @ApiPropertyOptional({ nullable: true }) order_item_id!: string | null;
  @ApiPropertyOptional({ nullable: true }) reason!: string | null;
  @ApiPropertyOptional({ nullable: true }) created_by_name!: string | null;
  @ApiProperty() created_at!: string;
}

export class PaginatedStockMovementsDto {
  @ApiProperty({ type: [StockMovementResponseDto] }) data!: StockMovementResponseDto[];
  @ApiProperty() meta!: { page: number; limit: number; total: number; total_pages: number };
}

export class SellerInventoryOptionsDto {
  @ApiProperty({ type: 'array' })
  warehouses!: Array<{ id: string; name: string; code: string; is_default: boolean }>;
  @ApiProperty({ type: 'array' })
  suppliers!: Array<{ id: string; name: string; country_code: string }>;
  @ApiProperty({ type: 'array' })
  listing_variants!: Array<{
    id: string;
    sku: string;
    product_name: string;
    variant_name: string;
    unit_code: string;
    currency_code: string;
  }>;
  @ApiProperty({ type: 'array' })
  currencies!: Array<{ code: string; name: string; symbol: string; minor_unit: number }>;
}

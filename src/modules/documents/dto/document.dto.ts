import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

export interface UploadedDocumentFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

const optionalIdSchema = z.preprocess(
  emptyToUndefined,
  z.string().trim().regex(/^\d+$/, 'ID must be a positive integer string').optional(),
);

const optionalDateSchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be formatted as YYYY-MM-DD')
    .optional(),
);

export const listDocumentTypesQuerySchema = z.object({
  applies_to: z.preprocess(
    emptyToUndefined,
    z.enum(['user', 'seller', 'company', 'product']).optional(),
  ),
  country_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(2).optional(),
  ),
  include_inactive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export type ListDocumentTypesQuery = z.infer<typeof listDocumentTypesQuerySchema>;

export const uploadDocumentSchema = z
  .object({
    document_type_code: z.string().trim().min(2).max(80),
    seller_id: optionalIdSchema,
    company_id: optionalIdSchema,
    user_id: optionalIdSchema,
    product_id: optionalIdSchema,
    reference_number: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(120).optional()),
    issued_on: optionalDateSchema,
    expires_on: optionalDateSchema,
    replaces_document_id: optionalIdSchema,
  })
  .superRefine((data, ctx) => {
    const ownerTargets = [data.seller_id, data.company_id, data.user_id, data.product_id].filter(
      Boolean,
    );
    if (ownerTargets.length > 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['seller_id'],
        message: 'Specify at most one owner target (seller_id, company_id, user_id, or product_id)',
      });
    }

    if (data.issued_on && data.expires_on && data.expires_on < data.issued_on) {
      ctx.addIssue({
        code: 'custom',
        path: ['expires_on'],
        message: 'expires_on must be on or after issued_on',
      });
    }
  });

export type UploadDocumentInput = z.infer<typeof uploadDocumentSchema>;

export class UploadDocumentDto {
  @ApiProperty({ example: 'seller_trade_license' })
  document_type_code!: string;

  @ApiPropertyOptional({ example: '12' })
  seller_id?: string;

  @ApiPropertyOptional({ example: '5' })
  company_id?: string;

  @ApiPropertyOptional({ example: '1' })
  user_id?: string;

  @ApiPropertyOptional({ example: '42' })
  product_id?: string;

  @ApiPropertyOptional({ example: 'TRAD/DSCC/009182/2026' })
  reference_number?: string;

  @ApiPropertyOptional({ example: '2026-01-01' })
  issued_on?: string;

  @ApiPropertyOptional({ example: '2027-06-30' })
  expires_on?: string;

  @ApiPropertyOptional({ example: '42' })
  replaces_document_id?: string;

  @ApiProperty({ type: 'string', format: 'binary', description: 'PDF, JPEG, PNG, or WebP file' })
  file!: unknown;
}

export const listDocumentsQuerySchema = z
  .object({
    seller_id: optionalIdSchema,
    company_id: optionalIdSchema,
    user_id: optionalIdSchema,
    product_id: optionalIdSchema,
    document_type_code: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(80).optional()),
    status: z.preprocess(emptyToUndefined, z.enum(['pending', 'approved', 'rejected']).optional()),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .superRefine((data, ctx) => {
    const ownerTargets = [data.seller_id, data.company_id, data.user_id, data.product_id].filter(
      Boolean,
    );
    if (ownerTargets.length > 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['seller_id'],
        message: 'Specify at most one owner filter (seller_id, company_id, user_id, or product_id)',
      });
    }
  });

export type ListDocumentsQuery = z.infer<typeof listDocumentsQuerySchema>;

export const reviewDocumentSchema = z
  .object({
    decision: z.enum(['approved', 'rejected']),
    review_note: z.preprocess(emptyToUndefined, z.string().trim().min(3).max(500).optional()),
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'rejected' && !data.review_note) {
      ctx.addIssue({
        code: 'custom',
        path: ['review_note'],
        message: 'review_note is required when rejecting a document',
      });
    }
  });

export type ReviewDocumentInput = z.infer<typeof reviewDocumentSchema>;

export class ReviewDocumentDto {
  @ApiProperty({ example: 'approved', enum: ['approved', 'rejected'] })
  decision!: 'approved' | 'rejected';

  @ApiPropertyOptional({ example: 'Verified against official trade license registry' })
  review_note?: string;
}

export class DocumentTypeDto {
  @ApiProperty({ example: 'seller_trade_license' })
  code!: string;

  @ApiProperty({ example: 'Trade License / Business Registration' })
  name!: string;

  @ApiProperty({ example: 'seller', enum: ['user', 'seller', 'company', 'product'] })
  applies_to!: string;

  @ApiPropertyOptional({ example: 'BD', nullable: true })
  country_code!: string | null;

  @ApiProperty({ example: true })
  is_required!: boolean;

  @ApiProperty({ example: true })
  has_expiry!: boolean;

  @ApiProperty({ example: true })
  is_active!: boolean;
}

export class DocumentDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'seller_trade_license' })
  document_type_code!: string;

  @ApiPropertyOptional({ example: '12', nullable: true })
  seller_id!: string | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  company_id!: string | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  user_id!: string | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  product_id!: string | null;

  @ApiProperty({ example: 'pending', enum: ['pending', 'approved', 'rejected'] })
  status!: string;

  @ApiPropertyOptional({ example: 'TRAD/DSCC/009182/2026', nullable: true })
  reference_number!: string | null;

  @ApiProperty({ example: 'trade-license.pdf' })
  file_name!: string;

  @ApiProperty({ example: 'application/pdf' })
  mime_type!: string;

  @ApiProperty({ example: '245760' })
  size_bytes!: string;

  @ApiProperty({ example: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' })
  checksum_sha256!: string;

  @ApiPropertyOptional({ example: '2026-01-01', nullable: true })
  issued_on!: string | null;

  @ApiPropertyOptional({ example: '2027-06-30', nullable: true })
  expires_on!: string | null;

  @ApiPropertyOptional({ example: '9', nullable: true })
  reviewed_by_user_id!: string | null;

  @ApiPropertyOptional({ nullable: true })
  reviewed_at!: string | null;

  @ApiPropertyOptional({ nullable: true })
  review_note!: string | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  replaces_document_id!: string | null;

  @ApiProperty({ example: '4' })
  uploaded_by_user_id!: string;

  @ApiProperty({ example: '/api/v1/documents/1/download' })
  download_path!: string;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class PaginatedDocumentsResponseDto {
  @ApiProperty({ type: [DocumentDto] })
  items!: DocumentDto[];

  @ApiProperty({
    example: { page: 1, limit: 20, total: 1, total_pages: 1 },
  })
  meta!: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

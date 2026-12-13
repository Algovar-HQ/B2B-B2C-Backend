import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { DocumentsService } from './documents.service';
import {
  DocumentDto,
  DocumentTypeDto,
  type ListDocumentsQuery,
  listDocumentsQuerySchema,
  type ListDocumentTypesQuery,
  listDocumentTypesQuerySchema,
  PaginatedDocumentsResponseDto,
  ReviewDocumentDto,
  type ReviewDocumentInput,
  reviewDocumentSchema,
  UploadDocumentDto,
  type UploadDocumentInput,
  uploadDocumentSchema,
  type UploadedDocumentFile,
} from './dto/document.dto';

@ApiTags('Documents')
@ApiBearerAuth('JWT-auth')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get('types')
  @ApiOperation({ summary: 'List supported KYC/KYB document types' })
  @ApiQuery({ name: 'applies_to', required: false, enum: ['user', 'seller', 'company', 'product'] })
  @ApiQuery({ name: 'country_code', required: false, type: String })
  @ApiQuery({ name: 'include_inactive', required: false, enum: ['true', 'false'] })
  @ApiResponse({ status: 200, type: [DocumentTypeDto] })
  listDocumentTypes(
    @Query(new ZodValidationPipe(listDocumentTypesQuerySchema)) query: ListDocumentTypesQuery,
  ): Promise<DocumentTypeDto[]> {
    return this.documentsService.listDocumentTypes(query);
  }

  @Post()
  @UseInterceptors(FileInterceptor('file'))
  @RateLimit({ limit: 20, windowSeconds: 60, keyPrefix: 'documents:upload' })
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a KYC/KYB PDF or image document to private storage' })
  @ApiBody({ type: UploadDocumentDto })
  @ApiResponse({ status: 201, type: DocumentDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 413, type: ApiErrorResponseDto })
  uploadDocument(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: UploadedDocumentFile | undefined,
    @Body(new ZodValidationPipe(uploadDocumentSchema)) body: UploadDocumentInput,
  ): Promise<DocumentDto> {
    return this.documentsService.uploadDocument(user, file, body);
  }

  @Get()
  @ApiOperation({
    summary: 'List documents for a seller store, company, or user (admins may list across queues)',
  })
  @ApiQuery({ name: 'seller_id', required: false, type: String })
  @ApiQuery({ name: 'company_id', required: false, type: String })
  @ApiQuery({ name: 'user_id', required: false, type: String })
  @ApiQuery({ name: 'document_type_code', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, enum: ['pending', 'approved', 'rejected'] })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, type: PaginatedDocumentsResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listDocuments(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listDocumentsQuerySchema)) query: ListDocumentsQuery,
  ): Promise<PaginatedDocumentsResponseDto> {
    return this.documentsService.listDocuments(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get document metadata (authorized owner or platform admin)' })
  @ApiResponse({ status: 200, type: DocumentDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getDocument(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DocumentDto> {
    return this.documentsService.getDocument(id, user);
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Download private KYC/KYB document file (authorized owner or admin)' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  async downloadDocument(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const fileResult = await this.documentsService.downloadDocument(id, user);
    res.set({
      'Content-Type': fileResult.mimeType,
      'Content-Disposition': `attachment; filename="${fileResult.fileName}"`,
      'Content-Length': fileResult.sizeBytes,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
    return new StreamableFile(fileResult.stream);
  }

  @Patch(':id/review')
  @Roles('super_admin', 'platform_admin')
  @Permissions('documents:write')
  @ApiOperation({ summary: 'Approve or reject an uploaded document (platform admin only)' })
  @ApiBody({ type: ReviewDocumentDto })
  @ApiResponse({ status: 200, type: DocumentDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  reviewDocument(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(reviewDocumentSchema)) body: ReviewDocumentInput,
  ): Promise<DocumentDto> {
    return this.documentsService.reviewDocument(id, admin.id, body);
  }
}

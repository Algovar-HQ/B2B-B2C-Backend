import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { type CompanyUploadFileFields } from '../documents/documents.service';
import { CompaniesService } from './companies.service';
import {
  CompanyDto,
  CreateCompanyDto,
  type CreateCompanyInput,
  createCompanySchema,
  UpdateCompanyDto,
  type UpdateCompanyInput,
  updateCompanySchema,
  VerifyCompanyDto,
  type VerifyCompanyInput,
  verifyCompanySchema,
} from './dto/company.dto';

@ApiTags('Companies')
@ApiBearerAuth('JWT-auth')
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companiesService: CompaniesService) {}

  @Post()
  @Roles('b2b_buyer', 'super_admin', 'platform_admin')
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'trade_license', maxCount: 1 },
      { name: 'tax_certificate', maxCount: 1 },
      { name: 'vat_certificate', maxCount: 1 },
      { name: 'tax_exemption_certificate', maxCount: 1 },
    ]),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({
    summary:
      'Step 2 B2B Onboarding: Create a company (one per user, optionally attach KYB documents in multipart/form-data)',
  })
  @ApiBody({ type: CreateCompanyDto })
  @ApiResponse({ status: 201, type: CompanyDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  @ApiResponse({ status: 413, type: ApiErrorResponseDto })
  createCompany(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFiles() files: CompanyUploadFileFields | undefined,
    @Body(new ZodValidationPipe(createCompanySchema)) body: CreateCompanyInput,
  ): Promise<CompanyDto> {
    return this.companiesService.createCompany(user.id, body, files);
  }

  @Get('me')
  @ApiOperation({ summary: 'Get the authenticated user’s company' })
  @ApiResponse({ status: 200, type: CompanyDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getMyCompany(@CurrentUser() user: AuthenticatedUser): Promise<CompanyDto> {
    return this.companiesService.getMyCompany(user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get company details (company owner or platform admin)' })
  @ApiResponse({ status: 200, type: CompanyDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getCompany(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser): Promise<CompanyDto> {
    return this.companiesService.getCompany(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update company profile (company owner only)' })
  @ApiBody({ type: UpdateCompanyDto })
  @ApiResponse({ status: 200, type: CompanyDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updateCompany(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateCompanySchema)) body: UpdateCompanyInput,
  ): Promise<CompanyDto> {
    return this.companiesService.updateCompany(id, user, body);
  }

  @Patch(':id/verify')
  @Roles('super_admin', 'platform_admin')
  @Permissions('company:write')
  @ApiOperation({ summary: 'Approve or reject company verification (platform admin only)' })
  @ApiBody({ type: VerifyCompanyDto })
  @ApiResponse({ status: 200, type: CompanyDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  verifyCompany(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(verifyCompanySchema)) body: VerifyCompanyInput,
  ): Promise<CompanyDto> {
    return this.companiesService.verifyCompany(id, admin.id, body);
  }
}

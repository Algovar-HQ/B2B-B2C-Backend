import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AdminVerificationsService } from './admin-verifications.service';
import {
  AdminCompaniesPageDto,
  type AdminCompaniesQuery,
  adminCompaniesQuerySchema,
  AdminSellersPageDto,
  type AdminSellersQuery,
  adminSellersQuerySchema,
  AdminTaxRegistrationDto,
  AdminTaxRegistrationsPageDto,
  type AdminTaxRegistrationsQuery,
  adminTaxRegistrationsQuerySchema,
  VerifyTaxRegistrationDto,
  type VerifyTaxRegistrationInput,
  verifyTaxRegistrationSchema,
} from './dto/admin-verifications.dto';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@ApiTags('Admin Verifications')
@ApiBearerAuth('JWT-auth')
@UseGuards(PlatformStaffGuard)
@Controller('admin')
export class AdminVerificationsController {
  constructor(private readonly verificationsService: AdminVerificationsService) {}

  @Get('companies')
  @Permissions('company:read')
  @ApiOperation({ summary: 'List B2B companies for KYB verification queue' })
  @ApiResponse({ status: 200, type: AdminCompaniesPageDto })
  listCompanies(
    @Query(new ZodValidationPipe(adminCompaniesQuerySchema)) query: AdminCompaniesQuery,
  ): Promise<AdminCompaniesPageDto> {
    return this.verificationsService.listCompanies(query);
  }

  @Get('sellers')
  @Permissions('seller:read')
  @ApiOperation({ summary: 'List seller stores for KYC verification queue' })
  @ApiResponse({ status: 200, type: AdminSellersPageDto })
  listSellers(
    @Query(new ZodValidationPipe(adminSellersQuerySchema)) query: AdminSellersQuery,
  ): Promise<AdminSellersPageDto> {
    return this.verificationsService.listSellers(query);
  }

  @Get('tax-registrations')
  @Permissions('tax_registrations:read')
  @ApiOperation({ summary: 'List company & seller country tax registrations for verification' })
  @ApiResponse({ status: 200, type: AdminTaxRegistrationsPageDto })
  listTaxRegistrations(
    @Query(new ZodValidationPipe(adminTaxRegistrationsQuerySchema))
    query: AdminTaxRegistrationsQuery,
  ): Promise<AdminTaxRegistrationsPageDto> {
    return this.verificationsService.listTaxRegistrations(query);
  }

  @Patch('tax-registrations/:id/verify')
  @Permissions('tax_registrations:write')
  @ApiOperation({ summary: 'Verify or reject a company or seller tax registration' })
  @ApiBody({ type: VerifyTaxRegistrationDto })
  @ApiResponse({ status: 200, type: AdminTaxRegistrationDto })
  verifyTaxRegistration(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(verifyTaxRegistrationSchema)) body: VerifyTaxRegistrationInput,
  ): Promise<AdminTaxRegistrationDto> {
    return this.verificationsService.verifyTaxRegistration(id, admin.id, body);
  }
}

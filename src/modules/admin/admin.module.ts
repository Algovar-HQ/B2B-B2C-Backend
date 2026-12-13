import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { DocumentsModule } from '../documents/documents.module';
import { AVATAR_MAX_FILE_BYTES } from '../documents/utils/file-validation.util';
import { UsersModule } from '../users/users.module';
import { AdminCatalogController } from './admin-catalog.controller';
import { AdminCatalogService } from './admin-catalog.service';
import { AdminCommunicationsController } from './admin-communications.controller';
import { AdminCommunicationsService } from './admin-communications.service';
import { AdminFxTaxController } from './admin-fx-tax.controller';
import { AdminFxTaxService } from './admin-fx-tax.service';
import { AdminLocalesController } from './admin-locales.controller';
import { AdminLocalesService } from './admin-locales.service';
import { AdminProfileController } from './admin-profile.controller';
import { AdminProfileService } from './admin-profile.service';
import { AdminReferenceController } from './admin-reference.controller';
import { AdminReferenceService } from './admin-reference.service';
import { AdminRolesController } from './admin-roles.controller';
import { AdminRolesService } from './admin-roles.service';
import { AdminSettingsController } from './admin-settings.controller';
import { AdminSettingsService } from './admin-settings.service';
import { AdminShippingController } from './admin-shipping.controller';
import { AdminShippingService } from './admin-shipping.service';
import { AdminTaxonomyController, CatalogMediaController } from './admin-taxonomy.controller';
import { AdminTaxonomyService } from './admin-taxonomy.service';
import { AdminVerificationsController } from './admin-verifications.controller';
import { AdminVerificationsService } from './admin-verifications.service';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@Module({
  imports: [
    UsersModule,
    DocumentsModule,
    MulterModule.register({
      limits: {
        fileSize: AVATAR_MAX_FILE_BYTES,
        files: 1,
      },
    }),
  ],
  controllers: [
    AdminProfileController,
    AdminRolesController,
    AdminSettingsController,
    AdminLocalesController,
    AdminReferenceController,
    AdminFxTaxController,
    AdminVerificationsController,
    AdminTaxonomyController,
    AdminCatalogController,
    AdminShippingController,
    CatalogMediaController,
    AdminCommunicationsController,
  ],
  providers: [
    AdminProfileService,
    AdminRolesService,
    AdminSettingsService,
    AdminLocalesService,
    AdminReferenceService,
    AdminFxTaxService,
    AdminVerificationsService,
    AdminTaxonomyService,
    AdminCatalogService,
    AdminShippingService,
    AdminCommunicationsService,
    PlatformStaffGuard,
  ],
  exports: [
    AdminProfileService,
    AdminRolesService,
    AdminSettingsService,
    AdminLocalesService,
    AdminReferenceService,
    AdminFxTaxService,
    AdminVerificationsService,
    AdminTaxonomyService,
    AdminCatalogService,
    AdminShippingService,
    AdminCommunicationsService,
    PlatformStaffGuard,
  ],
})
export class AdminModule {}

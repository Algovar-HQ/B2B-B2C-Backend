import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { AVATAR_MAX_FILE_BYTES } from '../documents/utils/file-validation.util';
import { UsersModule } from '../users/users.module';
import { AdminLocalesController } from './admin-locales.controller';
import { AdminLocalesService } from './admin-locales.service';
import { AdminProfileController } from './admin-profile.controller';
import { AdminProfileService } from './admin-profile.service';
import { AdminRolesController } from './admin-roles.controller';
import { AdminRolesService } from './admin-roles.service';
import { AdminSettingsController } from './admin-settings.controller';
import { AdminSettingsService } from './admin-settings.service';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@Module({
  imports: [
    UsersModule,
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
  ],
  providers: [
    AdminProfileService,
    AdminRolesService,
    AdminSettingsService,
    AdminLocalesService,
    PlatformStaffGuard,
  ],
  exports: [
    AdminProfileService,
    AdminRolesService,
    AdminSettingsService,
    AdminLocalesService,
    PlatformStaffGuard,
  ],
})
export class AdminModule {}

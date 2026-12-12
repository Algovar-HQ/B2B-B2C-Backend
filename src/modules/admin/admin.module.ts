import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { AVATAR_MAX_FILE_BYTES } from '../documents/utils/file-validation.util';
import { UsersModule } from '../users/users.module';
import { AdminProfileController } from './admin-profile.controller';
import { AdminProfileService } from './admin-profile.service';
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
  controllers: [AdminProfileController],
  providers: [AdminProfileService, PlatformStaffGuard],
  exports: [AdminProfileService, PlatformStaffGuard],
})
export class AdminModule {}

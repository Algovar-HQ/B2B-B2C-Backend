import { forwardRef, Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { AuthModule } from '../auth/auth.module';
import { DocumentsModule } from '../documents/documents.module';
import { AVATAR_MAX_FILE_BYTES } from '../documents/utils/file-validation.util';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [
    DocumentsModule,
    forwardRef(() => AuthModule),
    MulterModule.register({
      limits: {
        fileSize: AVATAR_MAX_FILE_BYTES,
        files: 1,
      },
    }),
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}

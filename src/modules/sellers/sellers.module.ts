import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { AppConfigService } from '../../common/config/app-config.service';
import { AuthModule } from '../auth/auth.module';
import { DocumentsModule } from '../documents/documents.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SellerMemberGuard } from './guards/seller-member.guard';
import { SellerMasterDataController } from './seller-master-data.controller';
import { SellerMasterDataService } from './seller-master-data.service';
import { SellersController } from './sellers.controller';
import { SellersService } from './sellers.service';

@Module({
  imports: [
    NotificationsModule,
    AuthModule,
    DocumentsModule,
    MulterModule.registerAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        limits: {
          fileSize: config.documentMaxFileBytes,
          files: 4,
        },
      }),
    }),
  ],
  controllers: [SellersController, SellerMasterDataController],
  providers: [SellersService, SellerMasterDataService, SellerMemberGuard],
  exports: [SellersService, SellerMasterDataService, SellerMemberGuard],
})
export class SellersModule {}

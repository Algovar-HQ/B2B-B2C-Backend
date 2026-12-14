import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { AppConfigService } from '../../common/config/app-config.service';
import { AuditModule } from '../audit/audit.module';
import { DocumentsModule } from '../documents/documents.module';
import { PricingModule } from '../pricing/pricing.module';
import { SellersModule } from '../sellers/sellers.module';
import { AdminListingsController } from './admin-listings.controller';
import { ListingsService } from './listings.service';
import { SellerListingsController } from './seller-listings.controller';

@Module({
  imports: [
    AuditModule,
    SellersModule,
    DocumentsModule,
    PricingModule,
    MulterModule.registerAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        limits: {
          fileSize: config.documentMaxFileBytes,
          files: 1,
        },
      }),
    }),
  ],
  controllers: [SellerListingsController, AdminListingsController],
  providers: [ListingsService],
  exports: [ListingsService],
})
export class ListingsModule {}

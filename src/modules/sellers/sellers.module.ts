import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { AppConfigService } from '../../common/config/app-config.service';
import { AuthModule } from '../auth/auth.module';
import { DocumentsModule } from '../documents/documents.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SellerMemberGuard } from './guards/seller-member.guard';
import { SellerInventoryController } from './seller-inventory.controller';
import { SellerInventoryService } from './seller-inventory.service';
import { SellerListingsController } from './seller-listings.controller';
import { SellerListingsService } from './seller-listings.service';
import { SellerMasterDataController } from './seller-master-data.controller';
import { SellerMasterDataService } from './seller-master-data.service';
import { SellerPricingController } from './seller-pricing.controller';
import { SellerPricingService } from './seller-pricing.service';
import { SellerPromotionsController } from './seller-promotions.controller';
import { SellerPromotionsService } from './seller-promotions.service';
import {
  SellerProductMediaStreamController,
  SellerProductsController,
} from './seller-products.controller';
import { SellerProductsService } from './seller-products.service';
import { SellerShippingController } from './seller-shipping.controller';
import { SellerShippingService } from './seller-shipping.service';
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
  controllers: [
    SellersController,
    SellerMasterDataController,
    SellerProductsController,
    SellerProductMediaStreamController,
    SellerListingsController,
    SellerPricingController,
    SellerInventoryController,
    SellerShippingController,
    SellerPromotionsController,
  ],
  providers: [
    SellersService,
    SellerMasterDataService,
    SellerProductsService,
    SellerListingsService,
    SellerPricingService,
    SellerInventoryService,
    SellerShippingService,
    SellerPromotionsService,
    SellerMemberGuard,
  ],
  exports: [
    SellersService,
    SellerMasterDataService,
    SellerProductsService,
    SellerListingsService,
    SellerPricingService,
    SellerInventoryService,
    SellerShippingService,
    SellerPromotionsService,
    SellerMemberGuard,
  ],
})
export class SellersModule {}

import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { SellerMemberGuard } from './guards/seller-member.guard';
import { SellersController } from './sellers.controller';
import { SellersService } from './sellers.service';

@Module({
  imports: [NotificationsModule],
  controllers: [SellersController],
  providers: [SellersService, SellerMemberGuard],
  exports: [SellersService, SellerMemberGuard],
})
export class SellersModule {}

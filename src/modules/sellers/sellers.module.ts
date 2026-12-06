import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SellerMemberGuard } from './guards/seller-member.guard';
import { SellersController } from './sellers.controller';
import { SellersService } from './sellers.service';

@Module({
  imports: [NotificationsModule, AuthModule],
  controllers: [SellersController],
  providers: [SellersService, SellerMemberGuard],
  exports: [SellersService, SellerMemberGuard],
})
export class SellersModule {}

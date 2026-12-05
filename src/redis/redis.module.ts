import { Global, Module } from '@nestjs/common';
import { AuthCacheService } from './auth-cache.service';
import { RedisService } from './redis.service';

@Global()
@Module({
  providers: [RedisService, AuthCacheService],
  exports: [RedisService, AuthCacheService],
})
export class RedisModule {}

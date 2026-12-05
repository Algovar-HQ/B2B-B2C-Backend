import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Request, type Response } from 'express';
import { AppConfigService } from '../config/app-config.service';
import { RATE_LIMIT_KEY, type RateLimitOptions } from '../decorators/rate-limit.decorator';
import { AppException } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-codes';
import { RedisService } from '../../redis/redis.service';

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly fallbackBuckets = new Map<string, { count: number; resetAtMs: number }>();

  constructor(
    private readonly reflector: Reflector,
    private readonly config: AppConfigService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.config.rateLimitEnabled) {
      return true;
    }

    const options = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!options) {
      return true;
    }

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const ip = this.extractClientIp(req);
    const bucketKey = `rl:${options.keyPrefix}:${ip}`;

    const result =
      (await this.redis?.incrWithTtl(bucketKey, options.windowSeconds)) ??
      this.incrFallback(bucketKey, options.windowSeconds);

    const remaining = Math.max(0, options.limit - result.count);
    res.setHeader('X-RateLimit-Limit', String(options.limit));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (result.count > options.limit) {
      res.setHeader('Retry-After', String(Math.max(1, result.ttlSeconds)));
      throw new AppException({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.TOO_MANY_REQUESTS,
        message: 'Too many requests; please try again later',
      });
    }

    return true;
  }

  private incrFallback(key: string, windowSeconds: number): { count: number; ttlSeconds: number } {
    const now = Date.now();
    const existing = this.fallbackBuckets.get(key);

    if (!existing || existing.resetAtMs <= now) {
      const resetAtMs = now + windowSeconds * 1000;
      this.fallbackBuckets.set(key, { count: 1, resetAtMs });
      return { count: 1, ttlSeconds: windowSeconds };
    }

    existing.count += 1;
    const ttlSeconds = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
    return { count: existing.count, ttlSeconds };
  }

  private extractClientIp(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
      return forwarded.split(',')[0].trim();
    }
    return req.ip ?? req.socket.remoteAddress ?? 'unknown';
  }
}

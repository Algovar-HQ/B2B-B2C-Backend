import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { AppConfigService } from '../common/config/app-config.service';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;
  private available = false;

  constructor(private readonly config: AppConfigService) {
    this.client = new Redis(this.config.redisUrl, {
      keyPrefix: this.config.redisKeyPrefix,
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 3000,
      enableOfflineQueue: false,
      retryStrategy: (times) => Math.min(times * 200, 3000),
    });

    this.client.on('ready', () => {
      this.available = true;
    });

    this.client.on('end', () => {
      this.available = false;
    });

    this.client.on('error', (error: Error) => {
      this.available = false;
      this.logger.warn(`Redis client error: ${error.message}`);
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
      await this.client.ping();
      this.available = true;
      this.logger.log('Redis connection established');
    } catch (error) {
      this.available = false;
      const message = error instanceof Error ? error.message : 'Unknown Redis error';
      this.logger.warn(`Redis unavailable on startup; falling back to PostgreSQL (${message})`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.available = false;
    try {
      await this.client.quit();
      this.logger.log('Redis connection closed');
    } catch {
      this.client.disconnect();
    }
  }

  isAvailable(): boolean {
    return this.available && this.client.status === 'ready';
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (!this.isAvailable()) {
      return null;
    }
    try {
      const raw = await this.client.get(key);
      if (!raw) {
        return null;
      }
      return JSON.parse(raw) as T;
    } catch (error) {
      this.logger.warn(`Redis getJson failed for key "${key}": ${(error as Error).message}`);
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (!this.isAvailable() || ttlSeconds <= 0) {
      return;
    }
    try {
      await this.client.set(key, JSON.stringify(value), 'EX', Math.ceil(ttlSeconds));
    } catch (error) {
      this.logger.warn(`Redis setJson failed for key "${key}": ${(error as Error).message}`);
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (!this.isAvailable() || keys.length === 0) {
      return;
    }
    try {
      await this.client.del(...keys);
    } catch (error) {
      this.logger.warn(`Redis del failed: ${(error as Error).message}`);
    }
  }

  async incrWithTtl(
    key: string,
    windowSeconds: number,
  ): Promise<{ count: number; ttlSeconds: number } | null> {
    if (!this.isAvailable()) {
      return null;
    }
    try {
      const count = await this.client.incr(key);
      let ttlSeconds = await this.client.ttl(key);
      if (count === 1 || ttlSeconds < 0) {
        await this.client.expire(key, Math.ceil(windowSeconds));
        ttlSeconds = Math.ceil(windowSeconds);
      }
      return { count, ttlSeconds };
    } catch (error) {
      this.logger.warn(`Redis incrWithTtl failed for key "${key}": ${(error as Error).message}`);
      return null;
    }
  }

  async checkConnection(): Promise<{ status: 'up' | 'down'; latency_ms: number }> {
    const startedAt = Date.now();
    try {
      if (this.client.status === 'wait') {
        await this.client.connect();
      }
      await this.client.ping();
      this.available = true;
      return {
        status: 'up',
        latency_ms: Date.now() - startedAt,
      };
    } catch (error) {
      this.available = false;
      const message = error instanceof Error ? error.message : 'Unknown Redis error';
      this.logger.warn(`Redis readiness check failed: ${message}`);
      return {
        status: 'down',
        latency_ms: Date.now() - startedAt,
      };
    }
  }
}

import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../common/config/app-config.service';
import { parseDurationToSeconds } from '../modules/auth/utils/duration.util';
import { RedisService } from './redis.service';

export interface CachedSessionState {
  userId: string;
  active: boolean;
  expiresAtMs: number;
}

export interface CachedUserSnapshot {
  isActive: boolean;
  fullName: string;
  roles: string[];
  permissions: string[];
}

const USER_CACHE_TTL_SECONDS = 300;
const MAX_SESSION_CACHE_TTL_SECONDS = 60 * 60 * 24 * 30;

@Injectable()
export class AuthCacheService {
  constructor(
    private readonly redis: RedisService,
    private readonly config: AppConfigService,
  ) {}

  private sessionKey(sessionId: string): string {
    return `auth:session:${sessionId}`;
  }

  private userKey(userId: string): string {
    return `auth:user:${userId}`;
  }

  private get accessTtlSeconds(): number {
    return parseDurationToSeconds(this.config.jwtAccessExpiresIn);
  }

  getSession(sessionId: string): Promise<CachedSessionState | null> {
    return this.redis.getJson<CachedSessionState>(this.sessionKey(sessionId));
  }

  async setSessionActive(sessionId: string, userId: string, expiresAt: Date): Promise<void> {
    const remainingSeconds = Math.floor((expiresAt.getTime() - Date.now()) / 1000);
    if (remainingSeconds <= 0) {
      return;
    }

    const ttlSeconds = Math.min(remainingSeconds, MAX_SESSION_CACHE_TTL_SECONDS);
    await this.redis.setJson(
      this.sessionKey(sessionId),
      {
        userId,
        active: true,
        expiresAtMs: expiresAt.getTime(),
      } satisfies CachedSessionState,
      ttlSeconds,
    );
  }

  async markSessionRevoked(sessionId: string, ttlSeconds?: number): Promise<void> {
    const ttl = ttlSeconds ?? this.accessTtlSeconds;
    await this.redis.setJson(
      this.sessionKey(sessionId),
      {
        userId: '',
        active: false,
        expiresAtMs: 0,
      } satisfies CachedSessionState,
      ttl,
    );
  }

  async markSessionsRevoked(sessionIds: Array<string | bigint>): Promise<void> {
    await Promise.all(
      sessionIds.map((id) => this.markSessionRevoked(typeof id === 'bigint' ? id.toString() : id)),
    );
  }

  getUser(userId: string): Promise<CachedUserSnapshot | null> {
    return this.redis.getJson<CachedUserSnapshot>(this.userKey(userId));
  }

  setUser(userId: string, snapshot: CachedUserSnapshot): Promise<void> {
    return this.redis.setJson(this.userKey(userId), snapshot, USER_CACHE_TTL_SECONDS);
  }

  invalidateUser(userId: string): Promise<void> {
    return this.redis.del(this.userKey(userId));
  }
}

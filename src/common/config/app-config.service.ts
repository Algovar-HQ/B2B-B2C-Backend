import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type EnvConfig } from './env.schema';

@Injectable()
export class AppConfigService {
  constructor(private readonly configService: ConfigService<EnvConfig, true>) {}

  get nodeEnv(): EnvConfig['NODE_ENV'] {
    return this.configService.get('NODE_ENV', { infer: true });
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  get appName(): string {
    return this.configService.get('APP_NAME', { infer: true });
  }

  get appVersion(): string {
    return this.configService.get('APP_VERSION', { infer: true });
  }

  get port(): number {
    return this.configService.get('PORT', { infer: true });
  }

  get apiPrefix(): string {
    return this.configService.get('API_PREFIX', { infer: true });
  }

  get corsOrigins(): string[] {
    return this.configService.get('CORS_ORIGINS', { infer: true });
  }

  get frontendUrl(): string {
    return this.configService.get('FRONTEND_URL', { infer: true });
  }

  get sellerInvitePath(): string {
    return this.configService.get('SELLER_INVITE_PATH', { infer: true });
  }

  get platformInvitePath(): string {
    return this.configService.get('PLATFORM_INVITE_PATH', { infer: true });
  }

  get swaggerEnabled(): boolean {
    return this.configService.get('SWAGGER_ENABLED', { infer: true });
  }

  get swaggerPath(): string {
    return this.configService.get('SWAGGER_PATH', { infer: true });
  }

  get databaseUrl(): string {
    return this.configService.get('DATABASE_URL', { infer: true });
  }

  get jwtAccessSecret(): string {
    return this.configService.get('JWT_ACCESS_SECRET', { infer: true });
  }

  get jwtAccessExpiresIn(): string {
    return this.configService.get('JWT_ACCESS_EXPIRES_IN', { infer: true });
  }

  get jwtRefreshSecret(): string {
    return this.configService.get('JWT_REFRESH_SECRET', { infer: true });
  }

  get jwtRefreshExpiresIn(): string {
    return this.configService.get('JWT_REFRESH_EXPIRES_IN', { infer: true });
  }

  get jwtIssuer(): string {
    return this.configService.get('JWT_ISSUER', { infer: true });
  }

  get jwtAudience(): string {
    return this.configService.get('JWT_AUDIENCE', { infer: true });
  }

  get redisUrl(): string {
    return this.configService.get('REDIS_URL', { infer: true });
  }

  get redisKeyPrefix(): string {
    return this.configService.get('REDIS_KEY_PREFIX', { infer: true });
  }

  get cookieRefreshName(): string {
    return this.configService.get('COOKIE_REFRESH_NAME', { infer: true });
  }

  get cookieSecure(): boolean {
    return this.configService.get('COOKIE_SECURE', { infer: true });
  }

  get cookieSameSite(): EnvConfig['COOKIE_SAME_SITE'] {
    return this.configService.get('COOKIE_SAME_SITE', { infer: true });
  }

  get cookieDomain(): string | undefined {
    return this.configService.get('COOKIE_DOMAIN', { infer: true });
  }

  get cookiePath(): string {
    return this.configService.get('COOKIE_PATH', { infer: true });
  }

  get emailProvider(): EnvConfig['EMAIL_PROVIDER'] {
    return this.configService.get('EMAIL_PROVIDER', { infer: true });
  }

  get emailFrom(): string {
    return this.configService.get('EMAIL_FROM', { infer: true });
  }

  get emailFromName(): string {
    return this.configService.get('EMAIL_FROM_NAME', { infer: true });
  }

  get resendApiKey(): string | undefined {
    return this.configService.get('RESEND_API_KEY', { infer: true });
  }

  get brevoApiKey(): string | undefined {
    return this.configService.get('BREVO_API_KEY', { infer: true });
  }

  get smtpHost(): string {
    return this.configService.get('SMTP_HOST', { infer: true });
  }

  get smtpPort(): number {
    return this.configService.get('SMTP_PORT', { infer: true });
  }

  get smtpSecure(): boolean {
    return this.configService.get('SMTP_SECURE', { infer: true });
  }

  get smtpUser(): string | undefined {
    return this.configService.get('SMTP_USER', { infer: true });
  }

  get smtpPass(): string | undefined {
    return this.configService.get('SMTP_PASS', { infer: true });
  }

  get smtpFrom(): string {
    return this.configService.get('SMTP_FROM', { infer: true });
  }

  get smsProvider(): EnvConfig['SMS_PROVIDER'] {
    return this.configService.get('SMS_PROVIDER', { infer: true });
  }

  get smsWebhookUrl(): string | undefined {
    return this.configService.get('SMS_WEBHOOK_URL', { infer: true });
  }

  get smsWebhookToken(): string | undefined {
    return this.configService.get('SMS_WEBHOOK_TOKEN', { infer: true });
  }

  get otpTtlSeconds(): number {
    return this.configService.get('OTP_TTL_SECONDS', { infer: true });
  }

  get otpCooldownSeconds(): number {
    return this.configService.get('OTP_COOLDOWN_SECONDS', { infer: true });
  }

  get otpMaxAttempts(): number {
    return this.configService.get('OTP_MAX_ATTEMPTS', { infer: true });
  }

  get otpHmacSecret(): string {
    return this.configService.get('OTP_HMAC_SECRET', { infer: true });
  }

  get mfaEncryptionKey(): string {
    return this.configService.get('MFA_ENCRYPTION_KEY', { infer: true });
  }

  get authMaxFailedLoginAttempts(): number {
    return this.configService.get('AUTH_MAX_FAILED_LOGIN_ATTEMPTS', { infer: true });
  }

  get authLockoutMinutes(): number {
    return this.configService.get('AUTH_LOCKOUT_MINUTES', { infer: true });
  }

  get rateLimitEnabled(): boolean {
    return this.configService.get('RATE_LIMIT_ENABLED', { infer: true });
  }

  get trustProxy(): boolean {
    return this.configService.get('TRUST_PROXY', { infer: true });
  }

  get googleClientId(): string | undefined {
    return this.configService.get('GOOGLE_CLIENT_ID', { infer: true });
  }

  get googleClientSecret(): string | undefined {
    return this.configService.get('GOOGLE_CLIENT_SECRET', { infer: true });
  }

  get googleCallbackUrl(): string | undefined {
    return this.configService.get('GOOGLE_CALLBACK_URL', { infer: true });
  }

  get googleAllowedClientIds(): string[] {
    const primary = this.googleClientId;
    const extra = this.configService.get('GOOGLE_OAUTH_ALLOWED_CLIENT_IDS', { infer: true });
    return Array.from(new Set([...(primary ? [primary] : []), ...extra]));
  }

  get googleFrontendCallbackPath(): string {
    return this.configService.get('GOOGLE_OAUTH_FRONTEND_CALLBACK_PATH', { infer: true });
  }

  get googleAllowedRedirectUris(): string[] {
    return this.configService.get('GOOGLE_OAUTH_ALLOWED_REDIRECT_URIS', { infer: true });
  }

  get localStoragePath(): string {
    return this.configService.get('LOCAL_STORAGE_PATH', { infer: true });
  }

  get documentMaxFileBytes(): number {
    return this.configService.get('DOCUMENT_MAX_FILE_BYTES', { infer: true });
  }
}

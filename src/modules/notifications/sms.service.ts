import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly config: AppConfigService) {}

  async sendOtpSms(phone: string, code: string, ttlMinutes: number): Promise<void> {
    const message = `${this.config.appName}: Your verification code is ${code}. Valid for ${ttlMinutes} minute(s).`;

    if (this.config.smsProvider === 'log') {
      this.logger.log(`SMS OTP dispatch queued via log provider (ending=${phone.slice(-4)})`);
      return;
    }

    const webhookUrl = this.config.smsWebhookUrl;
    if (!webhookUrl) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'SMS delivery provider is not configured',
      });
    }

    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (this.config.smsWebhookToken) {
      headers.authorization = `Bearer ${this.config.smsWebhookToken}`;
    }

    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ to: phone, message }),
    });

    if (!response.ok) {
      this.logger.error(`SMS webhook failed with HTTP ${response.status}`);
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Unable to deliver SMS verification code',
      });
    }

    this.logger.log(`Sent SMS OTP via webhook provider (ending=${phone.slice(-4)})`);
  }

  async sendSellerInvitationSms(
    phone: string,
    storeName: string,
    token: string,
    expiresInHours: number,
  ): Promise<void> {
    await this.sendInvitationSms(phone, storeName, token, expiresInHours);
  }

  async sendPlatformInvitationSms(
    phone: string,
    roleName: string,
    token: string,
    expiresInHours: number,
  ): Promise<void> {
    await this.sendInvitationSms(
      phone,
      `${this.config.appName} platform team (${roleName})`,
      token,
      expiresInHours,
    );
  }

  private async sendInvitationSms(
    phone: string,
    entityName: string,
    token: string,
    expiresInHours: number,
  ): Promise<void> {
    const message = `${this.config.appName}: You are invited to join ${entityName}. Token: ${token}. Expires in ${expiresInHours}h.`;

    if (this.config.smsProvider === 'log') {
      this.logger.log(
        `SMS invitation dispatch queued via log provider (ending=${phone.slice(-4)})`,
      );
      return;
    }

    const webhookUrl = this.config.smsWebhookUrl;
    if (!webhookUrl) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'SMS delivery provider is not configured',
      });
    }

    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (this.config.smsWebhookToken) {
      headers.authorization = `Bearer ${this.config.smsWebhookToken}`;
    }

    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ to: phone, message }),
    });

    if (!response.ok) {
      this.logger.error(`SMS webhook failed with HTTP ${response.status}`);
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Unable to deliver SMS invitation',
      });
    }

    this.logger.log(`Sent SMS invitation via webhook provider (ending=${phone.slice(-4)})`);
  }
}

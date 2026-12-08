import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';

export interface SendMailOptions {
  to: string;
  subject: string;
  text: string;
  html: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: Transporter | null = null;

  constructor(private readonly config: AppConfigService) {
    if (this.getProvider() === 'smtp' && this.config.smtpUser && this.config.smtpPass) {
      this.transporter = nodemailer.createTransport({
        host: this.config.smtpHost,
        port: this.config.smtpPort,
        secure: this.config.smtpSecure,
        connectionTimeout: 8_000,
        greetingTimeout: 8_000,
        socketTimeout: 12_000,
        auth: {
          user: this.config.smtpUser,
          pass: this.config.smtpPass,
        },
      });
    }
  }

  private getProvider(): 'smtp' | 'brevo' | 'resend' {
    return this.config.emailProvider ?? 'smtp';
  }

  private getFromAddress(): string {
    return this.config.emailFrom ?? this.config.smtpFrom ?? 'no-reply@b2b-b2c.local';
  }

  private parseSender(fromValue: string): { name: string; email: string } {
    const bracketMatch = fromValue.match(/^\s*"?([^"<]+?)"?\s*<([^>]+)>\s*$/);
    if (bracketMatch) {
      return {
        name: bracketMatch[1].trim() || this.config.emailFromName || this.config.appName,
        email: bracketMatch[2].trim(),
      };
    }

    const emailMatch = fromValue.match(/([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)/);
    if (emailMatch) {
      const email = emailMatch[1].trim();
      const namePart = fromValue.replace(emailMatch[0], '').replace(/["<>]/g, '').trim();
      return {
        name: namePart || this.config.emailFromName || this.config.appName,
        email,
      };
    }

    return {
      name: this.config.emailFromName ?? this.config.appName,
      email: fromValue.trim(),
    };
  }

  isConfigured(): boolean {
    const provider = this.getProvider();
    if (provider === 'resend') {
      return Boolean(this.config.resendApiKey);
    }
    if (provider === 'brevo') {
      return Boolean(this.config.brevoApiKey);
    }
    return this.transporter !== null;
  }

  async sendMail(options: SendMailOptions): Promise<void> {
    const provider = this.getProvider();

    if (provider === 'resend') {
      await this.sendViaResend(options);
      return;
    }

    if (provider === 'brevo') {
      await this.sendViaBrevo(options);
      return;
    }

    if (!this.transporter) {
      if (this.config.isProduction) {
        throw new AppException({
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          code: ErrorCode.SERVICE_UNAVAILABLE,
          message: 'Email delivery service is not configured',
        });
      }

      this.logger.warn(
        `Google SMTP credentials not configured; skipped sending "${options.subject}" email`,
      );
      return;
    }

    await this.transporter.sendMail({
      from: this.getFromAddress(),
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });

    this.logger.log(`Sent email "${options.subject}" via SMTP`);
  }

  private async sendViaResend(options: SendMailOptions): Promise<void> {
    const apiKey = this.config.resendApiKey;
    if (!apiKey) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Resend email delivery service is not configured',
      });
    }

    const fromRaw = this.getFromAddress();
    const { name, email } = this.parseSender(fromRaw);
    const fromHeader = fromRaw.includes('<') ? fromRaw : `${name} <${email}>`;

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromHeader,
        to: [options.to],
        subject: options.subject,
        text: options.text,
        html: options.html,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => response.statusText);
      this.logger.error(`Resend API error (${response.status}): ${errorText}`);
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Failed to send verification email via Resend',
      });
    }

    this.logger.log(`Sent email "${options.subject}" via Resend HTTPS API`);
  }

  private async sendViaBrevo(options: SendMailOptions): Promise<void> {
    const apiKey = this.config.brevoApiKey;
    if (!apiKey) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Brevo email delivery service is not configured',
      });
    }

    const sender = this.parseSender(this.getFromAddress());

    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender,
        to: [{ email: options.to }],
        subject: options.subject,
        textContent: options.text,
        htmlContent: options.html,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => response.statusText);
      this.logger.error(`Brevo API error (${response.status}): ${errorText}`);
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Failed to send verification email via Brevo',
      });
    }

    this.logger.log(`Sent email "${options.subject}" via Brevo HTTPS API`);
  }

  async sendOtpEmail(
    to: string,
    code: string,
    purposeLabel: string,
    ttlMinutes: number,
  ): Promise<void> {
    const appName = this.config.appName;
    const subject = `${appName}: Your ${purposeLabel} verification code`;
    const text = `Your ${purposeLabel} verification code is ${code}. It expires in ${ttlMinutes} minute(s). Do not share this code with anyone.`;
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #111827;">
        <h2 style="margin-bottom: 8px;">${this.escapeHtml(appName)}</h2>
        <p>Use the verification code below to complete your <strong>${this.escapeHtml(purposeLabel)}</strong>:</p>
        <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; padding: 14px 20px; background: #f3f4f6; border-radius: 8px; display: inline-block; margin: 12px 0;">
          ${this.escapeHtml(code)}
        </div>
        <p style="color: #4b5563; font-size: 14px;">This code expires in ${ttlMinutes} minute(s). If you did not request this, you can safely ignore this email.</p>
      </div>
    `.trim();

    await this.sendMail({ to, subject, text, html });
  }

  async sendSellerInvitationEmail(
    to: string,
    storeName: string,
    token: string,
    expiresInHours: number,
  ): Promise<void> {
    await this.sendEntityInvitationEmail({
      to,
      entityName: storeName,
      entityLabel: 'seller store',
      token,
      expiresInHours,
      invitePath: this.config.sellerInvitePath ?? '/sellers/invitations/onboard',
      ctaLabel: 'Accept Staff',
    });
  }

  async sendPlatformInvitationEmail(
    to: string,
    roleName: string,
    token: string,
    expiresInHours: number,
  ): Promise<void> {
    await this.sendEntityInvitationEmail({
      to,
      entityName: `${this.config.appName} (${roleName})`,
      entityLabel: 'platform staff on',
      token,
      expiresInHours,
      invitePath: this.config.platformInvitePath ?? '/platform/invitations/onboard',
      ctaLabel: 'Accept Platform Staff',
    });
  }

  private buildInviteUrl(invitePath: string, token: string): string {
    const baseUrl = (this.config.frontendUrl ?? 'http://localhost:3000').replace(/\/+$/, '');
    const normalizedPath = invitePath.startsWith('/') ? invitePath : `/${invitePath}`;
    return `${baseUrl}${normalizedPath}?token=${encodeURIComponent(token)}`;
  }

  private async sendEntityInvitationEmail(params: {
    to: string;
    entityName: string;
    entityLabel: string;
    token: string;
    expiresInHours: number;
    invitePath: string;
    ctaLabel: string;
  }): Promise<void> {
    const appName = this.config.appName;
    const inviteUrl = this.buildInviteUrl(params.invitePath, params.token);
    const subject = `${appName}: Invitation to join ${params.entityName}`;
    const text = `You have been invited to join ${params.entityLabel} ${params.entityName} on ${appName}. Accept here: ${inviteUrl} (or use token: ${params.token}). Expires in ${params.expiresInHours} hour(s).`;
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #111827;">
        <h2 style="margin-bottom: 8px;">${this.escapeHtml(appName)}</h2>
        <p>You have been invited to join ${this.escapeHtml(params.entityLabel)} <strong>${this.escapeHtml(params.entityName)}</strong>.</p>
        <div style="margin: 20px 0;">
          <a
            href="${this.escapeHtml(inviteUrl)}"
            style="display: inline-block; padding: 12px 24px; background-color: #111827; color: #ffffff; text-decoration: none; font-weight: bold; border-radius: 6px;"
          >${this.escapeHtml(params.ctaLabel)}</a>
        </div>
        <p style="color: #4b5563; font-size: 13px;">If the button doesn&apos;t work, open this link in your browser:</p>
        <p style="font-size: 13px; word-break: break-all;">
          <a href="${this.escapeHtml(inviteUrl)}" style="color: #2563eb;">${this.escapeHtml(inviteUrl)}</a>
        </p>
        <p style="color: #4b5563; font-size: 13px; margin-top: 16px;">Or use this invitation token:</p>
        <div style="font-size: 14px; font-weight: bold; padding: 12px 16px; background: #f3f4f6; border-radius: 8px; word-break: break-all; margin: 8px 0;">
          ${this.escapeHtml(params.token)}
        </div>
        <p style="color: #4b5563; font-size: 14px;">This invitation expires in ${params.expiresInHours} hour(s).</p>
      </div>
    `.trim();

    await this.sendMail({ to: params.to, subject, text, html });
  }

  private escapeHtml(value: string): string {
    return value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }
}

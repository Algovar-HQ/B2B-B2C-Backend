import { jest } from '@jest/globals';
import { type AppConfigService } from '../../common/config/app-config.service';
import { EmailService } from './email.service';

describe('EmailService', () => {
  it('renders an Accept Staff button pointing to the configured frontend onboarding URL', async () => {
    const config = {
      appName: 'Trade Hub',
      isProduction: false,
      frontendUrl: 'https://app.tradehub.example/',
      sellerInvitePath: '/sellers/invitations/onboard',
      smtpUser: undefined,
      smtpPass: undefined,
    } as unknown as AppConfigService;

    const service = new EmailService(config);
    const sendMailSpy = jest.spyOn(service, 'sendMail').mockImplementation(() => Promise.resolve());

    await service.sendSellerInvitationEmail(
      'staff@dhakasupply.com',
      'Dhaka Supply Hub',
      'tok+123&abc',
      72,
    );

    expect(sendMailSpy).toHaveBeenCalledTimes(1);
    const mail = sendMailSpy.mock.calls[0][0];
    const expectedUrl =
      'https://app.tradehub.example/sellers/invitations/onboard?token=tok%2B123%26abc';

    expect(mail.to).toBe('staff@dhakasupply.com');
    expect(mail.text).toContain(expectedUrl);
    expect(mail.html).toContain('>Accept Staff</a>');
    expect(mail.html).toContain(
      'href="https://app.tradehub.example/sellers/invitations/onboard?token=tok%2B123%26abc"',
    );
  });

  it('renders an Accept Platform Staff button pointing to the configured platform onboarding URL', async () => {
    const config = {
      appName: 'Trade Hub',
      isProduction: false,
      frontendUrl: 'https://app.tradehub.example',
      sellerInvitePath: '/sellers/invitations/onboard',
      platformInvitePath: '/platform/invitations/onboard',
      smtpUser: undefined,
      smtpPass: undefined,
    } as unknown as AppConfigService;

    const service = new EmailService(config);
    const sendMailSpy = jest.spyOn(service, 'sendMail').mockImplementation(() => Promise.resolve());

    await service.sendPlatformInvitationEmail(
      'ops@tradehub.example',
      'Platform Admin',
      'ptok-99',
      72,
    );

    expect(sendMailSpy).toHaveBeenCalledTimes(1);
    const mail = sendMailSpy.mock.calls[0][0];
    const expectedUrl = 'https://app.tradehub.example/platform/invitations/onboard?token=ptok-99';

    expect(mail.to).toBe('ops@tradehub.example');
    expect(mail.text).toContain(expectedUrl);
    expect(mail.html).toContain('>Accept Platform Staff</a>');
    expect(mail.html).toContain(`href="${expectedUrl}"`);
  });

  it('sends email via Resend HTTPS API when emailProvider is resend', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'email_123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const config = {
      appName: 'Trade Hub',
      isProduction: true,
      emailProvider: 'resend',
      emailFrom: 'onboarding@resend.dev',
      emailFromName: 'Trade Hub',
      resendApiKey: 're_test_key',
    } as unknown as AppConfigService;

    const service = new EmailService(config);
    expect(service.isConfigured()).toBe(true);

    await service.sendMail({
      to: 'seller@example.com',
      subject: 'Test OTP',
      text: 'Your code is 123456',
      html: '<p>Your code is 123456</p>',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer re_test_key');

    fetchMock.mockRestore();
  });

  it('sends email via Brevo HTTPS API when emailProvider is brevo', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ messageId: '<msg_123>' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const config = {
      appName: 'Trade Hub',
      isProduction: true,
      emailProvider: 'brevo',
      emailFrom: 'Trade Hub <owner@gmail.com>',
      emailFromName: 'Trade Hub',
      brevoApiKey: 'xkeysib-test-key',
    } as unknown as AppConfigService;

    const service = new EmailService(config);
    expect(service.isConfigured()).toBe(true);

    await service.sendMail({
      to: 'seller@example.com',
      subject: 'Test OTP',
      text: 'Your code is 123456',
      html: '<p>Your code is 123456</p>',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init?.headers as Record<string, string>)['api-key']).toBe('xkeysib-test-key');
    expect(typeof init?.body).toBe('string');
    expect(JSON.parse(init?.body as string)).toMatchObject({
      sender: { name: 'Trade Hub', email: 'owner@gmail.com' },
      to: [{ email: 'seller@example.com' }],
    });

    const parsedFallback = (
      service as unknown as {
        parseSender(v: string): { name: string; email: string };
      }
    ).parseSender('Trade Hub tradehub@gmail.com');
    expect(parsedFallback).toEqual({ name: 'Trade Hub', email: 'tradehub@gmail.com' });

    fetchMock.mockRestore();
  });
});

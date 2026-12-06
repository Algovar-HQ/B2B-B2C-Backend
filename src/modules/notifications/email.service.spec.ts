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
});

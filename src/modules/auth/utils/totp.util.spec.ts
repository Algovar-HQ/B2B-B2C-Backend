import { decryptSecret, encryptSecret } from './crypto-secret.util';
import { buildOtpAuthUri, generateTotpCode, generateTotpSecret, verifyTotpCode } from './totp.util';

describe('TOTP & Secret Encryption Utilities', () => {
  it('generates Base32 secret, otpauth URI, and verifies 6-digit TOTP codes', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]+$/);

    const uri = buildOtpAuthUri({
      issuer: 'B2B-B2C',
      accountName: 'buyer@example.com',
      secret,
    });
    expect(uri).toContain('otpauth://totp/');
    expect(uri).toContain(`secret=${secret}`);

    const now = Date.now();
    const code = generateTotpCode(secret, now);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code, 1, now)).toBe(true);
    expect(verifyTotpCode(secret, '000000', 0, now + 90_000)).toBe(false);
  });

  it('encrypts and decrypts MFA secrets with AES-256-GCM', () => {
    const key = 'test-mfa-encryption-key-minimum-32-chars';
    const secret = 'JBSWY3DPEHPK3PXP';
    const encrypted = encryptSecret(secret, key);

    expect(encrypted).not.toContain(secret);
    expect(encrypted.split(':')).toHaveLength(3);
    expect(decryptSecret(encrypted, key)).toBe(secret);
  });
});

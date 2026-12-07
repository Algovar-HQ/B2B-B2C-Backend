import { createHmac, timingSafeEqual } from 'node:crypto';

export function hashScopedOtp(
  secret: string,
  channel: string,
  purpose: string,
  identifier: string,
  code: string,
): string {
  return createHmac('sha256', secret)
    .update(`${channel}:${purpose}:${identifier}:${code}`)
    .digest('hex');
}

export function constantTimeEqualsHex(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

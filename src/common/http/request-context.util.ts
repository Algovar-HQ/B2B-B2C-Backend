import { type CookieOptions, type Request, type Response } from 'express';
import { type RequestWithContext } from '../middleware/request-id.middleware';

export interface RequestClientContext {
  ipAddress: string | null;
  userAgent: string | null;
  requestId?: string | null;
}

export interface CookieDescriptor {
  name: string;
  options: CookieOptions;
  maxAgeMs: number;
}

export function extractRequestClientContext(req: Request): RequestClientContext {
  // Express populates req.ip safely from X-Forwarded-For only when "trust proxy" is enabled.
  const ipAddress = req.ip || req.socket?.remoteAddress || null;
  const userAgentHeader = req.headers['user-agent'];
  const userAgent = typeof userAgentHeader === 'string' ? userAgentHeader : null;
  const requestId = (req as RequestWithContext).requestId ?? null;

  return { ipAddress, userAgent, requestId };
}

export function setCookieFromDescriptor(
  res: Response,
  descriptor: CookieDescriptor,
  value: string,
): void {
  res.cookie(descriptor.name, value, {
    ...descriptor.options,
    maxAge: descriptor.maxAgeMs,
  });
}

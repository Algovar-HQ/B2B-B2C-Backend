import { HttpStatus } from '@nestjs/common';
import { type Reflector } from '@nestjs/core';
import { type AppConfigService } from '../config/app-config.service';
import { AppException } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-codes';
import { RateLimitGuard } from './rate-limit.guard';

describe('RateLimitGuard', () => {
  const config = { rateLimitEnabled: true } as AppConfigService;

  const createContext = (ip = '127.0.0.1') => {
    const headers: Record<string, string> = {};
    const context = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ headers: {}, ip }),
        getResponse: () => ({
          setHeader: (k: string, v: string) => {
            headers[k] = v;
          },
        }),
      }),
    };
    return { context: context as never, headers };
  };

  it('allows requests under limit and throws 429 when limit is exceeded', async () => {
    const reflector = {
      getAllAndOverride: () => ({ limit: 2, windowSeconds: 60, keyPrefix: 'test:login' }),
    } as unknown as Reflector;

    const guard = new RateLimitGuard(reflector, config);

    await expect(guard.canActivate(createContext().context)).resolves.toBe(true);
    await expect(guard.canActivate(createContext().context)).resolves.toBe(true);

    const third = createContext();
    try {
      await guard.canActivate(third.context);
      fail('Expected 429 TOO_MANY_REQUESTS');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      expect((error as AppException).code).toBe(ErrorCode.TOO_MANY_REQUESTS);
      expect(third.headers['Retry-After']).toBeDefined();
    }
  });

  it('ignores spoofed x-forwarded-for headers and relies on req.ip', async () => {
    const reflector = {
      getAllAndOverride: () => ({ limit: 1, windowSeconds: 60, keyPrefix: 'test:spoof' }),
    } as unknown as Reflector;
    const guard = new RateLimitGuard(reflector, config);

    const makeSpoofedCtx = (forwarded: string) =>
      ({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({ headers: { 'x-forwarded-for': forwarded }, ip: '10.0.0.5' }),
          getResponse: () => ({ setHeader: () => undefined }),
        }),
      }) as never;

    await expect(guard.canActivate(makeSpoofedCtx('1.1.1.1'))).resolves.toBe(true);
    await expect(guard.canActivate(makeSpoofedCtx('2.2.2.2'))).rejects.toMatchObject({
      code: ErrorCode.TOO_MANY_REQUESTS,
    });
  });
});

import { jest } from '@jest/globals';
import { type ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { type AppConfigService } from '../config/app-config.service';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { AppException } from './app.exception';
import { ErrorCode } from './error-codes';

describe('AllExceptionsFilter', () => {
  const createMockHost = () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const request = {
      method: 'POST',
      originalUrl: '/api/v1/auth/login',
      url: '/api/v1/auth/login',
      requestId: 'req-123',
      headers: {},
    };
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => request,
      }),
    } as unknown as ArgumentsHost;

    return { host, status, json };
  };

  it('formats AppException into structured API error response', () => {
    const config = { isProduction: false } as AppConfigService;
    const filter = new AllExceptionsFilter(config);
    const { host, status, json } = createMockHost();

    filter.catch(
      new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.TOKEN_REUSE_DETECTED,
        message: 'Refresh token reuse detected',
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(401);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        status_code: 401,
        path: '/api/v1/auth/login',
        request_id: 'req-123',
        error: {
          code: ErrorCode.TOKEN_REUSE_DETECTED,
          message: 'Refresh token reuse detected',
        },
      }),
    );
  });

  it('redacts unexpected internal error details in production', () => {
    const config = { isProduction: true } as AppConfigService;
    const filter = new AllExceptionsFilter(config);
    const { host, status, json } = createMockHost();

    filter.catch(new Error('sensitive database host info'), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        status_code: 500,
        error: {
          code: ErrorCode.INTERNAL_SERVER_ERROR,
          message: 'An unexpected error occurred',
        },
      }),
    );
  });

  it('maps standard Nest HttpException to consistent error code', () => {
    const config = { isProduction: false } as AppConfigService;
    const filter = new AllExceptionsFilter(config);
    const { host, status, json } = createMockHost();

    filter.catch(new HttpException('Not Found', HttpStatus.NOT_FOUND), host);

    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        status_code: 404,
        error: {
          code: ErrorCode.NOT_FOUND,
          message: 'Not Found',
        },
      }),
    );
  });
});

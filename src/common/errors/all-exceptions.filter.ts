import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { AppConfigService } from '../config/app-config.service';
import { AppException, type ErrorDetail } from './app.exception';
import { ErrorCode } from './error-codes';

interface RequestWithId extends Request {
  requestId?: string;
}

export interface ApiErrorResponse {
  success: false;
  status_code: number;
  error: {
    code: string;
    message: string;
    details?: ErrorDetail[];
  };
  timestamp: string;
  path: string;
  request_id: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly config: AppConfigService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithId>();

    const requestId =
      request.requestId ??
      (typeof request.headers['x-request-id'] === 'string'
        ? request.headers['x-request-id']
        : 'unknown');

    const resolved = this.resolveException(exception);

    const payload: ApiErrorResponse = {
      success: false,
      status_code: resolved.statusCode,
      error: {
        code: resolved.code,
        message: resolved.message,
        ...(resolved.details && resolved.details.length > 0 ? { details: resolved.details } : {}),
      },
      timestamp: new Date().toISOString(),
      path: request.originalUrl || request.url,
      request_id: requestId,
    };

    if (resolved.statusCode >= 500) {
      this.logger.error(
        `[${requestId}] ${request.method} ${payload.path} -> ${resolved.statusCode} ${resolved.code}: ${resolved.internalMessage}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else {
      this.logger.warn(
        `[${requestId}] ${request.method} ${payload.path} -> ${resolved.statusCode} ${resolved.code}: ${resolved.message}`,
      );
    }

    response.status(resolved.statusCode).json(payload);
  }

  private resolveException(exception: unknown): {
    statusCode: number;
    code: string;
    message: string;
    internalMessage: string;
    details?: ErrorDetail[];
  } {
    if (exception instanceof AppException) {
      return {
        statusCode: exception.getStatus(),
        code: exception.code,
        message: exception.message,
        internalMessage: exception.message,
        details: exception.details,
      };
    }

    if (exception instanceof ZodError) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Request validation failed',
        internalMessage: exception.message,
        details: exception.issues.map((issue) => ({
          field: issue.path.join('.') || 'body',
          message: issue.message,
          code: issue.code,
        })),
      };
    }

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const rawResponse = exception.getResponse();
      const message = this.extractHttpMessage(rawResponse, exception.message);
      return {
        statusCode,
        code: this.mapStatusToErrorCode(statusCode),
        message,
        internalMessage: message,
      };
    }

    const prismaMapped = this.tryMapPrismaKnownError(exception);
    if (prismaMapped) {
      return prismaMapped;
    }

    const internalMessage =
      exception instanceof Error ? exception.message : 'Unknown internal error';

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: ErrorCode.INTERNAL_SERVER_ERROR,
      message: this.config.isProduction ? 'An unexpected error occurred' : internalMessage,
      internalMessage,
    };
  }

  private extractHttpMessage(rawResponse: string | object, fallback: string): string {
    if (typeof rawResponse === 'string') {
      return rawResponse;
    }
    if ('message' in rawResponse) {
      const msg = rawResponse.message;
      if (Array.isArray(msg)) {
        return msg.map(String).join('; ');
      }
      if (typeof msg === 'string') {
        return msg;
      }
    }
    return fallback;
  }

  private mapStatusToErrorCode(statusCode: number): ErrorCode {
    switch (statusCode) {
      case 400:
        return ErrorCode.BAD_REQUEST;
      case 401:
        return ErrorCode.UNAUTHORIZED;
      case 403:
        return ErrorCode.FORBIDDEN;
      case 404:
        return ErrorCode.NOT_FOUND;
      case 409:
        return ErrorCode.CONFLICT;
      case 429:
        return ErrorCode.TOO_MANY_REQUESTS;
      case 503:
        return ErrorCode.SERVICE_UNAVAILABLE;
      default:
        return statusCode >= 500 ? ErrorCode.INTERNAL_SERVER_ERROR : ErrorCode.BAD_REQUEST;
    }
  }

  private tryMapPrismaKnownError(exception: unknown): {
    statusCode: number;
    code: string;
    message: string;
    internalMessage: string;
  } | null {
    if (
      typeof exception !== 'object' ||
      exception === null ||
      !('code' in exception) ||
      typeof exception.code !== 'string'
    ) {
      return null;
    }

    const prismaCode = exception.code;
    const rawMessage = exception instanceof Error ? exception.message : 'Database error';

    if (prismaCode === 'P2002') {
      return {
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'A record with the provided unique value already exists',
        internalMessage: rawMessage,
      };
    }

    if (prismaCode === 'P2025') {
      return {
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Requested record was not found',
        internalMessage: rawMessage,
      };
    }

    return null;
  }
}

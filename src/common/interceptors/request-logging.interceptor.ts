import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common';
import { type Response } from 'express';
import { type Observable, tap } from 'rxjs';
import { type RequestWithContext } from '../middleware/request-id.middleware';

@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(RequestLoggingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<RequestWithContext>();
    const response = http.getResponse<Response>();
    const startedAt = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          const durationMs = Date.now() - startedAt;
          const requestId = request.requestId ?? 'unknown';
          this.logger.log(
            `[${requestId}] ${request.method} ${request.originalUrl || request.url} ${response.statusCode} (${durationMs}ms)`,
          );
        },
      }),
    );
  }
}

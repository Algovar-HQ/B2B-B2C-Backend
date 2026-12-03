import { HttpException, HttpStatus } from '@nestjs/common';
import { type ErrorCode } from './error-codes';

export interface ErrorDetail {
  field?: string;
  message: string;
  code?: string;
}

export interface AppExceptionOptions {
  code: ErrorCode;
  message: string;
  statusCode?: HttpStatus;
  details?: ErrorDetail[];
}

export class AppException extends HttpException {
  readonly code: ErrorCode;
  readonly details?: ErrorDetail[];

  constructor(options: AppExceptionOptions) {
    const statusCode = options.statusCode ?? HttpStatus.BAD_REQUEST;
    super(
      {
        code: options.code,
        message: options.message,
        details: options.details,
      },
      statusCode,
    );
    this.code = options.code;
    this.details = options.details;
  }
}

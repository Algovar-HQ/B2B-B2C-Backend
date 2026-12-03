import { HttpStatus } from '@nestjs/common';
import { z } from 'zod';
import { AppException } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-codes';
import { ZodValidationPipe } from './zod-validation.pipe';

describe('ZodValidationPipe', () => {
  const schema = z.object({
    email: z.email(),
    age: z.number().int().min(18),
  });

  const pipe = new ZodValidationPipe(schema);

  it('returns parsed data when input is valid', () => {
    const result = pipe.transform({ email: 'user@example.com', age: 25 });
    expect(result).toEqual({ email: 'user@example.com', age: 25 });
  });

  it('throws AppException with VALIDATION_ERROR and field details on invalid input', () => {
    try {
      pipe.transform({ email: 'not-an-email', age: 15 });
      fail('Expected ZodValidationPipe to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      const appErr = error as AppException;
      expect(appErr.getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect(appErr.code).toBe(ErrorCode.VALIDATION_ERROR);
      expect(appErr.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'email' }),
          expect.objectContaining({ field: 'age' }),
        ]),
      );
    }
  });
});

import { HttpStatus } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { AppException } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-codes';

export function parseNumericId(rawId: string, label = 'ID'): bigint {
  if (!/^\d+$/.test(rawId)) {
    throw new AppException({
      statusCode: HttpStatus.BAD_REQUEST,
      code: ErrorCode.BAD_REQUEST,
      message: `Invalid ${label} format`,
    });
  }
  return BigInt(rawId);
}

export function hashInvitationToken(rawToken: string): string {
  return createHash('sha256').update(rawToken.trim()).digest('hex');
}

export async function findUserByInviteTarget(
  client: Pick<Prisma.TransactionClient, 'user'>,
  email: string | null,
  phone: string | null,
): Promise<'email' | 'phone' | null> {
  if (email) {
    const existingEmail = await client.user.findUnique({
      where: { email: email.toLowerCase() },
      select: { id: true },
    });
    if (existingEmail) {
      return 'email';
    }
  }

  if (phone) {
    const existingPhone = await client.user.findUnique({
      where: { phone },
      select: { id: true },
    });
    if (existingPhone) {
      return 'phone';
    }
  }

  return null;
}

export function throwIfExistingInviteUser(
  conflict: 'email' | 'phone' | null,
  targetLabel: string,
): void {
  if (conflict === 'email') {
    throw new AppException({
      statusCode: HttpStatus.CONFLICT,
      code: ErrorCode.CONFLICT,
      message: `A user with this email already exists. ${targetLabel} invitations can only be sent to new accounts.`,
    });
  }
  if (conflict === 'phone') {
    throw new AppException({
      statusCode: HttpStatus.CONFLICT,
      code: ErrorCode.CONFLICT,
      message: `A user with this phone number already exists. ${targetLabel} invitations can only be sent to new accounts.`,
    });
  }
}

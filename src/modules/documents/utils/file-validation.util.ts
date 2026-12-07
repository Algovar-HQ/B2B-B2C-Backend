import { HttpStatus } from '@nestjs/common';
import { createHash } from 'node:crypto';
import * as path from 'node:path';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { type UploadedDocumentFile } from '../dto/document.dto';

export interface ValidatedDocumentFile {
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
  extension: '.pdf' | '.jpg' | '.png' | '.webp';
  sizeBytes: number;
  checksumSha256: string;
  buffer: Buffer;
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

export function detectAllowedFileType(
  buffer: Buffer,
): Pick<ValidatedDocumentFile, 'mimeType' | 'extension'> | null {
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mimeType: 'application/pdf', extension: '.pdf' };
  }

  if (buffer.length >= PNG_MAGIC.length && PNG_MAGIC.every((byte, idx) => buffer[idx] === byte)) {
    return { mimeType: 'image/png', extension: '.png' };
  }

  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: '.jpg' };
  }

  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: '.webp' };
  }

  return null;
}

export function sanitizeOriginalFileName(rawName: string | undefined, fallbackExt: string): string {
  const normalized = (rawName ?? '').replace(/\\/g, '/');
  const base = path
    .basename(normalized)
    .replace(/[\r\n\0"\\/:*?<>|]+/g, '_')
    .trim();

  if (!base || base === '.' || base === '..') {
    return `document${fallbackExt}`;
  }

  return base.slice(0, 180);
}

export function inspectUploadedDocument(
  file: UploadedDocumentFile | undefined,
  maxBytes: number,
): ValidatedDocumentFile {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.byteLength === 0) {
    throw new AppException({
      statusCode: HttpStatus.BAD_REQUEST,
      code: ErrorCode.BAD_REQUEST,
      message: 'Document file is required',
    });
  }

  if (file.buffer.byteLength > maxBytes) {
    throw new AppException({
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      code: ErrorCode.BAD_REQUEST,
      message: `Document exceeds maximum allowed size of ${maxBytes} bytes`,
    });
  }

  const detected = detectAllowedFileType(file.buffer);
  if (!detected) {
    throw new AppException({
      statusCode: HttpStatus.BAD_REQUEST,
      code: ErrorCode.BAD_REQUEST,
      message: 'Unsupported or invalid file content. Allowed formats: PDF, JPEG, PNG, WebP',
    });
  }

  const checksumSha256 = createHash('sha256').update(file.buffer).digest('hex');

  return {
    fileName: sanitizeOriginalFileName(file.originalname, detected.extension),
    mimeType: detected.mimeType,
    extension: detected.extension,
    sizeBytes: file.buffer.byteLength,
    checksumSha256,
    buffer: file.buffer,
  };
}

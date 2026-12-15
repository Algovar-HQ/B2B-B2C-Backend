import { HttpStatus } from '@nestjs/common';
import { createHash } from 'node:crypto';
import * as path from 'node:path';
import sharp from 'sharp';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { type UploadedDocumentFile } from '../dto/document.dto';

export const GLOBAL_IMAGE_MAX_FILE_BYTES = 2 * 1024 * 1024;
export const AVATAR_MAX_FILE_BYTES = GLOBAL_IMAGE_MAX_FILE_BYTES;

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

export interface ValidatedImageFile {
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: '.jpg' | '.png' | '.webp';
  sizeBytes: number;
  checksumSha256: string;
  buffer: Buffer;
}

export interface ImageCompressionOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  maxBytes?: number;
}

function replaceExtensionWithWebp(fileName: string): string {
  const parsed = path.parse(fileName);
  const baseName = parsed.name || 'image';
  return `${baseName}.webp`.slice(0, 180);
}

function inspectUploadedBinary(
  file: UploadedDocumentFile | undefined,
  maxBytes: number,
  options: {
    label: string;
    allowPdf: boolean;
    errorMessage: string;
  },
): ValidatedDocumentFile {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.byteLength === 0) {
    throw new AppException({
      statusCode: HttpStatus.BAD_REQUEST,
      code: ErrorCode.BAD_REQUEST,
      message: `${options.label} file is required`,
    });
  }

  if (file.buffer.byteLength > maxBytes) {
    throw new AppException({
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      code: ErrorCode.BAD_REQUEST,
      message: `${options.label} exceeds maximum allowed size of ${maxBytes} bytes`,
    });
  }

  const detected = detectAllowedFileType(file.buffer);
  if (!detected || (!options.allowPdf && detected.mimeType === 'application/pdf')) {
    throw new AppException({
      statusCode: HttpStatus.BAD_REQUEST,
      code: ErrorCode.BAD_REQUEST,
      message: options.errorMessage,
    });
  }

  if (
    detected.mimeType !== 'application/pdf' &&
    file.buffer.byteLength > GLOBAL_IMAGE_MAX_FILE_BYTES
  ) {
    throw new AppException({
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      code: ErrorCode.BAD_REQUEST,
      message: `Image exceeds maximum allowed size of ${GLOBAL_IMAGE_MAX_FILE_BYTES} bytes`,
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

export function inspectUploadedDocument(
  file: UploadedDocumentFile | undefined,
  maxBytes: number,
): ValidatedDocumentFile {
  return inspectUploadedBinary(file, maxBytes, {
    label: 'Document',
    allowPdf: true,
    errorMessage: 'Unsupported or invalid file content. Allowed formats: PDF, JPEG, PNG, WebP',
  });
}

export function inspectUploadedImage(
  file: UploadedDocumentFile | undefined,
  maxBytes: number = GLOBAL_IMAGE_MAX_FILE_BYTES,
): ValidatedImageFile {
  const effectiveMax = Math.min(maxBytes, GLOBAL_IMAGE_MAX_FILE_BYTES);
  return inspectUploadedBinary(file, effectiveMax, {
    label: 'Image',
    allowPdf: false,
    errorMessage: 'Unsupported or invalid image content. Allowed formats: JPEG, PNG, WebP',
  }) as ValidatedImageFile;
}

export async function compressImageToWebp(
  validated: Pick<ValidatedImageFile, 'fileName' | 'buffer'>,
  options: ImageCompressionOptions = {},
): Promise<ValidatedImageFile> {
  const maxWidth = options.maxWidth ?? 1920;
  const maxHeight = options.maxHeight ?? 1920;
  const quality = options.quality ?? 82;
  const maxBytes = Math.min(
    options.maxBytes ?? GLOBAL_IMAGE_MAX_FILE_BYTES,
    GLOBAL_IMAGE_MAX_FILE_BYTES,
  );

  let compressedBuffer: Buffer;
  try {
    compressedBuffer = await sharp(validated.buffer)
      .rotate()
      .resize({
        width: maxWidth,
        height: maxHeight,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality, effort: 4 })
      .toBuffer();
  } catch {
    throw new AppException({
      statusCode: HttpStatus.BAD_REQUEST,
      code: ErrorCode.BAD_REQUEST,
      message: 'Invalid or corrupted image file',
    });
  }

  if (compressedBuffer.byteLength > maxBytes) {
    throw new AppException({
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      code: ErrorCode.BAD_REQUEST,
      message: `Image exceeds maximum allowed size of ${maxBytes} bytes`,
    });
  }

  const checksumSha256 = createHash('sha256').update(compressedBuffer).digest('hex');

  return {
    fileName: replaceExtensionWithWebp(validated.fileName),
    mimeType: 'image/webp',
    extension: '.webp',
    sizeBytes: compressedBuffer.byteLength,
    checksumSha256,
    buffer: compressedBuffer,
  };
}

export async function prepareUploadedImage(
  file: UploadedDocumentFile | undefined,
  maxBytes: number = GLOBAL_IMAGE_MAX_FILE_BYTES,
  options: ImageCompressionOptions = {},
): Promise<ValidatedImageFile> {
  const validated = inspectUploadedImage(file, maxBytes);
  return compressImageToWebp(validated, { ...options, maxBytes });
}

export async function prepareUploadedDocument(
  file: UploadedDocumentFile | undefined,
  maxDocumentBytes: number,
  imageOptions: ImageCompressionOptions = {},
): Promise<ValidatedDocumentFile> {
  const validated = inspectUploadedDocument(file, maxDocumentBytes);
  if (validated.mimeType === 'application/pdf') {
    return validated;
  }
  return compressImageToWebp(validated, imageOptions);
}

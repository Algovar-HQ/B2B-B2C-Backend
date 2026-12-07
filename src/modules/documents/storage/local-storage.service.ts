import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { type Readable } from 'node:stream';
import { AppConfigService } from '../../../common/config/app-config.service';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { StorageService } from './storage.interface';

@Injectable()
export class LocalStorageService extends StorageService {
  private readonly logger = new Logger(LocalStorageService.name);
  private readonly rootDir: string;

  constructor(private readonly config: AppConfigService) {
    super();
    this.rootDir = path.resolve(this.config.localStoragePath);
  }

  async putObject(storageKey: string, data: Buffer): Promise<void> {
    const targetPath = this.resolveSafePath(storageKey);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, data, { flag: 'wx' });
    this.logger.debug(`Stored private object ${storageKey} (${data.byteLength} bytes)`);
  }

  async getObjectStream(storageKey: string): Promise<Readable> {
    const targetPath = this.resolveSafePath(storageKey);
    try {
      const stat = await fs.stat(targetPath);
      if (!stat.isFile()) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Document file not found in storage',
        });
      }
    } catch (error) {
      if (error instanceof AppException) {
        throw error;
      }
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Document file not found in storage',
      });
    }

    return createReadStream(targetPath);
  }

  async deleteObject(storageKey: string): Promise<void> {
    const targetPath = this.resolveSafePath(storageKey);
    await fs.rm(targetPath, { force: true });
  }

  private resolveSafePath(storageKey: string): string {
    if (!storageKey || storageKey.includes('\0') || storageKey.includes('\\')) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid storage key',
      });
    }

    const normalized = path.posix.normalize(storageKey);
    if (
      normalized === '.' ||
      normalized.startsWith('/') ||
      normalized === '..' ||
      normalized.startsWith('../')
    ) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid storage key path',
      });
    }

    const resolved = path.resolve(this.rootDir, normalized);
    if (!resolved.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Storage key resolves outside storage root',
      });
    }

    return resolved;
  }
}

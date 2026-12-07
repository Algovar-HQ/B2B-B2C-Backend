import { HttpStatus } from '@nestjs/common';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { type AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { LocalStorageService } from './storage/local-storage.service';
import { inspectUploadedDocument } from './utils/file-validation.util';

async function streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

describe('LocalStorageService and file validation', () => {
  let rootDir: string;
  let storage: LocalStorageService;

  beforeAll(async () => {
    rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'b2b-local-storage-'));
    storage = new LocalStorageService({
      localStoragePath: rootDir,
    } as AppConfigService);
  });

  afterAll(async () => {
    await fs.rm(rootDir, { recursive: true, force: true });
  });

  it('stores, streams, and deletes files safely within the private root directory', async () => {
    const key = 'documents/seller/10/test-license.pdf';
    const payload = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n');

    await storage.putObject(key, payload);
    const readBack = await streamToBuffer(await storage.getObjectStream(key));
    expect(readBack.equals(payload)).toBe(true);

    await storage.deleteObject(key);
    await expect(storage.getObjectStream(key)).rejects.toMatchObject({
      code: ErrorCode.NOT_FOUND,
    });
  });

  it('rejects path traversal and unsafe storage keys', async () => {
    const payload = Buffer.from('%PDF-1.4\n');
    for (const badKey of [
      '../outside.pdf',
      'documents/../../etc/passwd',
      '/abs/path.pdf',
      'windows\\path.pdf',
      'bad\0key.pdf',
    ]) {
      await expect(storage.putObject(badKey, payload)).rejects.toMatchObject({
        code: ErrorCode.BAD_REQUEST,
      });
    }
  });

  it('validates magic bytes and rejects spoofed or oversized uploads', () => {
    const validPdf = inspectUploadedDocument(
      {
        originalname: '../evil\\trade-license.pdf',
        mimetype: 'application/pdf',
        size: 16,
        buffer: Buffer.from('%PDF-1.7\ncontent'),
      },
      1024 * 1024,
    );
    expect(validPdf.mimeType).toBe('application/pdf');
    expect(validPdf.extension).toBe('.pdf');
    expect(validPdf.fileName).toBe('trade-license.pdf');
    expect(validPdf.checksumSha256).toHaveLength(64);

    // Spoofed HTML payload pretending to be a PDF
    expect(() =>
      inspectUploadedDocument(
        {
          originalname: 'fake.pdf',
          mimetype: 'application/pdf',
          size: 32,
          buffer: Buffer.from('<script>alert(1)</script>'),
        },
        1024 * 1024,
      ),
    ).toThrow(AppException);

    // Oversized file
    try {
      inspectUploadedDocument(
        {
          originalname: 'large.pdf',
          mimetype: 'application/pdf',
          size: 2048,
          buffer: Buffer.concat([Buffer.from('%PDF-1.4'), Buffer.alloc(2040)]),
        },
        1024,
      );
      fail('Expected 413 PAYLOAD_TOO_LARGE');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.PAYLOAD_TOO_LARGE);
    }
  });
});

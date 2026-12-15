import { HttpStatus } from '@nestjs/common';
import sharp from 'sharp';
import {
  GLOBAL_IMAGE_MAX_FILE_BYTES,
  prepareUploadedDocument,
  prepareUploadedImage,
} from './file-validation.util';

describe('file-validation.util (WebP compression & 2MB global image limit)', () => {
  it('compresses valid PNG/JPEG images to WebP and updates filename extension', async () => {
    const pngBuffer = await sharp({
      create: {
        width: 120,
        height: 80,
        channels: 4,
        background: { r: 24, g: 120, b: 220, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const prepared = await prepareUploadedImage({
      originalname: 'profile-photo.png',
      mimetype: 'image/png',
      size: pngBuffer.byteLength,
      buffer: pngBuffer,
    });

    expect(prepared.mimeType).toBe('image/webp');
    expect(prepared.extension).toBe('.webp');
    expect(prepared.fileName).toBe('profile-photo.webp');
    expect(prepared.buffer.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(prepared.buffer.subarray(8, 12).toString('ascii')).toBe('WEBP');
  });

  it('rejects images larger than the global 2MB limit even for document uploads', async () => {
    const oversizedPng = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(GLOBAL_IMAGE_MAX_FILE_BYTES + 1),
    ]);

    let caught: unknown;
    try {
      await prepareUploadedDocument(
        {
          originalname: 'huge.png',
          mimetype: 'image/png',
          size: oversizedPng.byteLength,
          buffer: oversizedPng,
        },
        10 * 1024 * 1024,
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as { getStatus: () => number }).getStatus()).toBe(HttpStatus.PAYLOAD_TOO_LARGE);
    expect((caught as Error).message).toContain(`${GLOBAL_IMAGE_MAX_FILE_BYTES} bytes`);
  });

  it('rejects corrupted image payloads with 400 BAD_REQUEST', async () => {
    const corruptPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);

    let caught: unknown;
    try {
      await prepareUploadedImage({
        originalname: 'corrupt.png',
        mimetype: 'image/png',
        size: corruptPng.byteLength,
        buffer: corruptPng,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as { getStatus: () => number }).getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect((caught as Error).message).toBe('Invalid or corrupted image file');
  });

  it('keeps PDFs uncompressed in prepareUploadedDocument while compressing image documents to WebP', async () => {
    const pdfBuffer = Buffer.from('%PDF-1.4\n%test');
    const pdfResult = await prepareUploadedDocument(
      {
        originalname: 'license.pdf',
        mimetype: 'application/pdf',
        size: pdfBuffer.byteLength,
        buffer: pdfBuffer,
      },
      10 * 1024 * 1024,
    );

    expect(pdfResult.mimeType).toBe('application/pdf');
    expect(pdfResult.extension).toBe('.pdf');

    const jpgBuffer = await sharp({
      create: {
        width: 40,
        height: 40,
        channels: 3,
        background: { r: 200, g: 50, b: 50 },
      },
    })
      .jpeg()
      .toBuffer();

    const imgDocResult = await prepareUploadedDocument(
      {
        originalname: 'license.jpg',
        mimetype: 'image/jpeg',
        size: jpgBuffer.byteLength,
        buffer: jpgBuffer,
      },
      10 * 1024 * 1024,
    );

    expect(imgDocResult.mimeType).toBe('image/webp');
    expect(imgDocResult.extension).toBe('.webp');
    expect(imgDocResult.fileName).toBe('license.webp');
  });
});

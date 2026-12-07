import { type Readable } from 'node:stream';

export abstract class StorageService {
  abstract putObject(storageKey: string, data: Buffer): Promise<void>;
  abstract getObjectStream(storageKey: string): Promise<Readable>;
  abstract deleteObject(storageKey: string): Promise<void>;
}

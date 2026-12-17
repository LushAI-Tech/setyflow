import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { StorageDisk, type StoredUpload, uploadToDisk } from '@nestjs/storage';

/** The folders images are kept in, one per kind. Keys are `<folder>/<uuid>.<ext>`. */
export const IMAGE_FOLDERS = ['avatars', 'band-covers', 'writers'] as const;
export type ImageFolder = (typeof IMAGE_FOLDERS)[number];

/** Types every browser shows, checked from the file's bytes (not its name or declared type). */
export const IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Band covers are compressed in the browser (16:9, JPEG) to fit this. */
export const MAX_COVER_BYTES = 500 * 1024;

/** The multipart field an image is sent in. */
export const IMAGE_FIELD = 'image';

/**
 * Accepts one image in the `image` field and streams it into storage before
 * the handler runs: a wrong type is a 415 and a file over `maxBytes` (5 MB by
 * default) a 413, with nothing stored. Each upload gets a new random key, so a
 * URL never changes content and can be cached forever.
 */
export const UploadImage = (
  folder: ImageFolder,
  { maxBytes = MAX_IMAGE_BYTES }: { maxBytes?: number } = {},
) =>
  UseInterceptors(
    FileInterceptor(IMAGE_FIELD, {
      storage: uploadToDisk({
        contentTypes: IMAGE_TYPES,
        key: (file) => `${folder}/${randomUUID()}${file.extension}`,
        cacheControl: 'public, max-age=31536000, immutable',
      }),
      limits: { fileSize: maxBytes, files: 1 },
    }),
  );

/** Uploaded images: their URLs, and cleaning up the ones no longer used. */
@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);
  private readonly baseUrl: string;

  constructor(
    private readonly disk: StorageDisk,
    config: ConfigService,
  ) {
    // Served by this app (`GET /media/...`) unless a CDN or public bucket is set.
    this.baseUrl = (
      config.get<string>('MEDIA_PUBLIC_URL') || '/api/media'
    ).replace(/\/+$/, '');
  }

  /** The URL the browser loads the image from. */
  urlFor(key: string): string {
    return `${this.baseUrl}/${key}`;
  }

  /** The upload from `@UploadImage()`, or a 400 when the request had none. */
  requireUpload(file: StoredUpload | undefined): StoredUpload {
    if (!file) {
      throw new BadRequestException(
        `${IMAGE_FIELD}: Attach an image (JPEG, PNG, WebP, GIF or AVIF, up to 5 MB)`,
      );
    }
    return file;
  }

  /**
   * Runs `save` with the stored image; if it fails (no access, say), the image
   * is deleted again so nothing is left behind.
   */
  async saveOrDiscard<T>(
    file: StoredUpload,
    save: () => Promise<T>,
  ): Promise<T> {
    try {
      return await save();
    } catch (error) {
      await this.remove(file.key);
      throw error;
    }
  }

  /**
   * Deletes an image no longer in use. Best effort: a failure is logged, not
   * thrown, since the change that replaced it has already been saved.
   */
  async remove(key: string | null | undefined): Promise<void> {
    if (!key) return;
    try {
      await this.disk.delete(key);
    } catch (error) {
      this.logger.warn(`Could not delete ${key}: ${String(error)}`);
    }
  }
}

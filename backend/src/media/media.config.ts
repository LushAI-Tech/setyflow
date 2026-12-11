import { resolve } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { LocalDisk, S3Disk, type StorageModuleOptions } from '@nestjs/storage';

/**
 * Where uploaded files live, from the environment:
 *
 * - `STORAGE_DRIVER=s3`: an S3 bucket (`S3_BUCKET`, `S3_REGION`). For R2, MinIO
 *   and other S3-compatible stores, also `S3_ENDPOINT` (and
 *   `S3_FORCE_PATH_STYLE=true` for MinIO). Credentials come from
 *   `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`, or the instance role.
 * - `STORAGE_DRIVER=local` (the default): a folder on this machine,
 *   `STORAGE_LOCAL_ROOT` (default `./storage`). For development only.
 */
export function createStorageOptions(
  config: ConfigService,
): StorageModuleOptions {
  const driver = config.get<string>('STORAGE_DRIVER') || 'local';
  if (driver === 's3') {
    const bucket = config.get<string>('S3_BUCKET');
    if (!bucket) throw new Error('STORAGE_DRIVER=s3 needs S3_BUCKET');
    const endpoint = config.get<string>('S3_ENDPOINT') || undefined;
    return {
      disks: {
        default: new S3Disk({
          bucket,
          region: config.get<string>('S3_REGION') || undefined,
          endpoint,
          forcePathStyle: config.get<string>('S3_FORCE_PATH_STYLE') === 'true',
        }),
      },
    };
  }
  if (driver !== 'local') {
    throw new Error(`STORAGE_DRIVER must be "local" or "s3", not "${driver}"`);
  }
  return {
    disks: {
      default: new LocalDisk({
        root: resolve(config.get<string>('STORAGE_LOCAL_ROOT') || 'storage'),
      }),
    },
  };
}

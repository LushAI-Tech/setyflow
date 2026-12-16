import { resolve } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { LocalDisk, S3Disk, type StorageModuleOptions } from '@nestjs/storage';
import { OBJECT_ACLS, type ObjectAcl, withObjectAcl } from './s3-acl.js';

/**
 * Where uploaded files live, from the environment:
 *
 * - `STORAGE_DRIVER=s3`: an S3 bucket (`S3_BUCKET`, `S3_REGION`). For R2, MinIO
 *   and other S3-compatible stores, also `S3_ENDPOINT` (and
 *   `S3_FORCE_PATH_STYLE=true` for MinIO). `S3_PREFIX` keeps everything under
 *   one path, for a bucket shared with other things.
 *   `S3_OBJECT_ACL=public-read` makes each upload public, for loading images
 *   straight from the bucket (`MEDIA_PUBLIC_URL`). Credentials come from
 *   `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`.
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
    // "/setlist/images/" and "setlist/images" both mean "setlist/images/".
    const path = (config.get<string>('S3_PREFIX') || '').replace(
      /^\/+|\/+$/g,
      '',
    );
    const acl = config.get<string>('S3_OBJECT_ACL') || undefined;
    if (acl && !OBJECT_ACLS.includes(acl as ObjectAcl)) {
      throw new Error(
        `S3_OBJECT_ACL must be one of ${OBJECT_ACLS.join(', ')}, not "${acl}"`,
      );
    }
    const endpoint = config.get<string>('S3_ENDPOINT') || undefined;
    const disk = new S3Disk({
      bucket,
      prefix: path ? `${path}/` : undefined,
      region: config.get<string>('S3_REGION') || undefined,
      endpoint,
      forcePathStyle: config.get<string>('S3_FORCE_PATH_STYLE') === 'true',
    });
    return {
      disks: { default: acl ? withObjectAcl(disk, acl as ObjectAcl) : disk },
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

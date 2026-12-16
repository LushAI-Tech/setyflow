import type { S3Disk } from '@nestjs/storage';

/** The ACLs uploads can be given. Unset: the bucket's default (private). */
export const OBJECT_ACLS = ['private', 'public-read'] as const;
export type ObjectAcl = (typeof OBJECT_ACLS)[number];

type WriteHeaders = (...args: unknown[]) => Record<string, string>;

/**
 * Makes the disk send `x-amz-acl` with every upload. `S3Disk` has no option for
 * it, so this wraps its private `writeHeaders()`, which builds the headers of
 * both single and multipart uploads before they are signed. Throws if a library
 * update removed it, rather than silently storing images nobody can load.
 */
export function withObjectAcl(disk: S3Disk, acl: ObjectAcl): S3Disk {
  const target = disk as unknown as { writeHeaders?: WriteHeaders };
  const original = target.writeHeaders;
  if (typeof original !== 'function') {
    throw new Error(
      'S3_OBJECT_ACL is not supported by this version of @nestjs/storage',
    );
  }
  target.writeHeaders = (...args) => ({
    ...original.apply(disk, args),
    'x-amz-acl': acl,
  });
  return disk;
}

import type { ConfigService } from '@nestjs/config';
import type { StorageDisk } from '@nestjs/storage';
import { createStorageOptions } from './media.config.js';

describe('createStorageOptions (s3)', () => {
  const requests: { method: string; url: string; headers: Headers }[] = [];

  beforeEach(() => {
    requests.length = 0;
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'test');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test');
    vi.stubGlobal('fetch', (url: URL, init: RequestInit) => {
      const method = init.method ?? 'GET';
      requests.push({
        method,
        url: String(url),
        headers: new Headers(init.headers),
      });
      const body =
        method === 'POST'
          ? '<InitiateMultipartUploadResult><UploadId>u1</UploadId></InitiateMultipartUploadResult>'
          : null;
      return Promise.resolve(
        new Response(body, { status: 200, headers: { etag: '"e"' } }),
      );
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function createDisk(extra: Record<string, string> = {}): StorageDisk {
    const env: Record<string, string> = {
      STORAGE_DRIVER: 's3',
      S3_BUCKET: 'my-bucket',
      S3_REGION: 'ap-south-1',
      ...extra,
    };
    const config = { get: (key: string) => env[key] };
    const options = createStorageOptions(config as unknown as ConfigService);
    return options.disks!.default as StorageDisk;
  }

  it.each([
    ['', ''],
    ['setlist/images', 'setlist/images/'],
    ['/setlist/images/', 'setlist/images/'],
  ])('stores under S3_PREFIX=%j', async (prefix, path) => {
    await createDisk({ S3_PREFIX: prefix }).put('avatars/a.png', 'x');
    expect(requests[0].url).toBe(
      `https://my-bucket.s3.ap-south-1.amazonaws.com/${path}avatars/a.png`,
    );
  });

  it('sends and signs S3_OBJECT_ACL', async () => {
    await createDisk({ S3_OBJECT_ACL: 'public-read' }).put('a.png', 'x');
    expect(requests[0].headers.get('x-amz-acl')).toBe('public-read');
    expect(requests[0].headers.get('authorization')).toMatch(
      /SignedHeaders=[^,]*x-amz-acl/,
    );
  });

  it('sends S3_OBJECT_ACL when a multipart upload starts', async () => {
    // Over the 8 MiB part size. Only the first request matters here.
    await createDisk({ S3_OBJECT_ACL: 'public-read' })
      .put('a.png', Buffer.alloc(9 * 1024 * 1024))
      .catch(() => undefined);
    expect(requests[0].method).toBe('POST');
    expect(requests[0].headers.get('x-amz-acl')).toBe('public-read');
  });

  it('sends no ACL by default, and refuses an unknown one', async () => {
    await createDisk().put('a.png', 'x');
    expect(requests[0].headers.has('x-amz-acl')).toBe(false);
    expect(() => createDisk({ S3_OBJECT_ACL: 'public' })).toThrow(
      'S3_OBJECT_ACL',
    );
  });
});

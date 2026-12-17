import { BadGatewayException, Injectable } from '@nestjs/common';

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 3_000_000;
const MAX_REDIRECTS = 3;

/** Fetches a web page. Swapped for a fake in tests. */
@Injectable()
export class PageFetcher {
  /**
   * The page's HTML. `allowed` is asked about the address and every redirect,
   * so a link can't make the server call anything but a supported site.
   */
  async get(url: URL, allowed: (url: URL) => boolean): Promise<string> {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    let at = url;
    try {
      for (let hops = 0; hops <= MAX_REDIRECTS; hops++) {
        if (!allowed(at)) break;
        const res = await fetch(at, {
          redirect: 'manual',
          signal,
          headers: {
            Accept: 'text/html',
            'User-Agent': 'Mozilla/5.0 (compatible; SongLinkReader/1.0)',
          },
        });
        const next = res.headers.get('location');
        if (res.status >= 300 && res.status < 400 && next) {
          await res.body?.cancel();
          at = new URL(next, at);
          continue;
        }
        if (!res.ok || !res.headers.get('content-type')?.includes('html')) {
          await res.body?.cancel();
          break;
        }
        return await readText(res);
      }
    } catch {
      // Unreachable, too slow or too big: the same to whoever pasted the link.
    }
    throw new BadGatewayException('That page could not be opened');
  }
}

async function readText(res: Response): Promise<string> {
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new Error('Page too big');
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

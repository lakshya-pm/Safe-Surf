import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { siteKey } from '../../shared/site-key.ts';

const compress = promisify(gzip);
const MAX_BYTES = 40_000_000;

/**
 * A public list of phishing hosts, so the extension is useful before the
 * community has reported anything. Kept in memory and passed on to extensions
 * by this server, so the list's publisher never sees who uses it.
 */
export class Feed {
  readonly name: string;
  #popular: ReadonlySet<string>;
  #hosts = new Set<string>();
  #file: { body: Buffer; etag: string } | null = null;
  updatedAt: Date | null = null;

  constructor(name: string, popular: ReadonlySet<string>) {
    this.name = name;
    this.#popular = popular;
  }

  get size() {
    return this.#hosts.size;
  }

  has(host: string) {
    return this.#hosts.has(host);
  }

  file() {
    return this.#file;
  }

  async download(url: string, cleared: ReadonlySet<string>) {
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`${this.name} answered ${response.status}`);
    const text = await response.text();
    if (text.length > MAX_BYTES) throw new Error(`${this.name} sent more than ${MAX_BYTES} bytes`);
    await this.load(text, cleared);
  }

  async load(text: string, cleared: ReadonlySet<string>) {
    const hosts = new Set<string>();
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const host = lines[i]!.trim().toLowerCase();
      if (host && !host.startsWith('#') && this.#accepts(host, cleared)) hosts.add(host);
      // Hundreds of thousands of lines: let other requests through in between.
      if (i % 2_000 === 1_999) await new Promise((resolve) => setImmediate(resolve));
    }
    // An empty or broken download must not switch protection off.
    if (hosts.size < this.#hosts.size / 2) throw new Error(`${this.name} shrank from ${this.#hosts.size} to ${hosts.size} hosts, keeping the old list`);
    this.#hosts = hosts;
    await this.#pack();
    this.updatedAt = new Date();
  }

  async remove(host: string) {
    if (this.#hosts.delete(host)) await this.#pack();
  }

  #accepts(host: string, cleared: ReadonlySet<string>) {
    if (!/^[a-z0-9.-]+$/.test(host) || cleared.has(host)) return false;
    const key = siteKey(`http://${host}`);
    // Whole platforms and well-known sites stay reachable even if the list names them.
    return key.ok && !key.page && !this.#popular.has(key.domain) && !cleared.has(key.key);
  }

  async #pack() {
    const text = [...this.#hosts].sort().join('\n');
    this.#file = { body: await compress(text), etag: `"${createHash('sha256').update(text).digest('hex').slice(0, 32)}"` };
  }
}

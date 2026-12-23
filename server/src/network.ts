import { createHmac } from 'node:crypto';
import { isIPv4, isIPv6 } from 'node:net';

/**
 * The part of an address shared by everyone on the same connection: a /24 for
 * IPv4, a /48 for IPv6. The address itself is never stored or logged.
 */
export function networkOf(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  const address = mapped ?? ip;
  if (isIPv4(address)) return address.split('.').slice(0, 3).join('.');
  if (!isIPv6(address)) return 'unknown';
  const [head = '', tail] = address.split('%')[0]!.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return groups.slice(0, 3).map((group) => parseInt(group, 16).toString(16)).join(':');
}

export const keyedHash = (secret: string, purpose: string, value: string): string =>
  createHmac('sha256', secret).update(`${purpose}\n${value}`).digest('hex');

/** Different for every site, so tags can't be used to follow one person around. */
export const networkTag = (secret: string, network: string, siteKey: string): string =>
  keyedHash(secret, 'network-tag', `${siteKey}\n${network}`).slice(0, 24);

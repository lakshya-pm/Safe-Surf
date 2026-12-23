import { randomBytes } from 'node:crypto';

export type Config = {
  port: number;
  host: string;
  /** Postgres address. Without one, an embedded database in .data/ is used. */
  databaseUrl: string | null;
  /** Keys the challenge signatures, network tags and moderator session. */
  secret: string;
  /** Password for /moderate. Without one, moderation is switched off. */
  adminPassword: string | null;
  /** Header that carries the visitor's address, set by the host's proxy. */
  clientIpHeader: string | null;
  /** Public list of phishing hosts, one per line. Empty switches it off. */
  feedUrl: string | null;
  feedName: string;
  workBits: number;
  secureCookies: boolean;
};

export const DEFAULT_FEED = 'https://phish.co.za/latest/phishing-domains-ACTIVE.txt';

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env['NODE_ENV'] === 'production';
  const secret = env['SECRET'] ?? '';
  const adminPassword = env['ADMIN_PASSWORD'] || null;
  if (production) {
    if (secret.length < 32) throw new Error('SECRET must be set to at least 32 random characters in production.');
    if (!env['DATABASE_URL']) throw new Error('DATABASE_URL must be set in production.');
    if (!env['CLIENT_IP_HEADER']) throw new Error('CLIENT_IP_HEADER must name the header your host sets, or "none" if the server is reached directly.');
    if (adminPassword && adminPassword.length < 16) throw new Error('ADMIN_PASSWORD must be at least 16 characters.');
  }
  const header = env['CLIENT_IP_HEADER'];
  return {
    port: Number(env['PORT'] ?? 8787),
    host: env['HOST'] ?? (production ? '0.0.0.0' : '127.0.0.1'),
    databaseUrl: env['DATABASE_URL'] || null,
    secret: secret || randomBytes(32).toString('hex'),
    adminPassword,
    clientIpHeader: !header || header === 'none' ? null : header.toLowerCase(),
    feedUrl: env['FEED_URL'] === undefined ? DEFAULT_FEED : env['FEED_URL'] || null,
    feedName: env['FEED_NAME'] ?? 'Phishing.Database',
    workBits: Number(env['WORK_BITS'] ?? 20),
    secureCookies: production,
  };
}

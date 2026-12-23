import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import rateLimit from '@fastify/rate-limit';
import Fastify, { LogController, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { parseSiteKey, siteKey } from '../../shared/site-key.ts';
import { CATEGORIES, MAX_NOTE_LENGTH, type Category, type ReportKind } from '../../shared/types.ts';
import { Refused, type Community, type Install } from './community.ts';
import type { Config } from './config.ts';
import type { Feed } from './feed.ts';
import { keyedHash, networkOf } from './network.ts';
import * as pages from './pages.ts';

const SESSION_HOURS = 12;
const LIST_CACHE_MS = 60_000;

export type AppOptions = {
  config: Pick<Config, 'secret' | 'adminPassword' | 'clientIpHeader' | 'secureCookies'>;
  community: Community;
  feed: Feed;
  clock?: () => Date;
  logger?: boolean;
};

export async function createApp({ config, community, feed, clock = () => new Date(), logger = false }: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    bodyLimit: 16_384,
    // Request logs would record visitors' IP addresses, so only errors are logged.
    logger: logger ? { level: 'warn' } : false,
    logController: new LogController({ disableRequestLogging: true }),
  });
  const css = await readFile(new URL('./style.css', import.meta.url), 'utf8');

  const networkFor = (request: FastifyRequest): string => {
    const header = config.clientIpHeader ? request.headers[config.clientIpHeader] : undefined;
    const ip = (Array.isArray(header) ? header[0] : header)?.split(',')[0]?.trim() || request.ip;
    return networkOf(ip);
  };

  await app.register(cookie);
  await app.register(formbody);
  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
    keyGenerator: (request) => keyedHash(config.secret, 'rate', networkFor(request)),
    errorResponseBuilder: (_request, context) => Object.assign(new Refused(429, 'slow-down', `Too many requests. Try again in ${context.after}.`), { statusCode: 429 }),
  });
  const perHour = (max: number) => ({ rateLimit: { max, timeWindow: '1 hour' } });

  app.addHook('onSend', async (_request, reply) => {
    reply.header('content-security-policy', "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    reply.header('x-content-type-options', 'nosniff');
    // Dispute links are secret, so they must not travel to other sites.
    reply.header('referrer-policy', 'no-referrer');
    if (config.secureCookies) reply.header('strict-transport-security', 'max-age=31536000');
  });

  app.setErrorHandler((error, request, reply) => {
    const refused = error instanceof Refused ? error : null;
    const status = refused?.status ?? (error as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    const text = refused?.message ?? (status >= 500 ? 'Something went wrong on our side. Try again in a minute.' : 'That request was not valid.');
    reply.status(status);
    if (request.url.startsWith('/v1/')) return reply.send({ error: refused?.code ?? 'error', message: text });
    return sendPage(reply, pages.message(status === 404 ? 'Not found' : "That didn't work", text));
  });
  app.setNotFoundHandler((request, reply) => {
    reply.status(404);
    if (request.url.startsWith('/v1/')) return reply.send({ error: 'not-found', message: 'No such address.' });
    return sendPage(reply, pages.message('Not found', 'There is nothing at this address.'));
  });

  const sendPage = (reply: FastifyReply, text: string) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').send(text);

  // --- API used by the extension ------------------------------------------

  const signedIn = async (request: FastifyRequest): Promise<Install> => {
    const token = /^Bearer ([\w-]{43})$/.exec(request.headers.authorization ?? '')?.[1];
    const install = token ? await community.installFor(token) : null;
    if (!install) throw new Refused(401, 'unknown-install', 'This copy of Safe Surf needs to register again.');
    return install;
  };

  let cached: { at: number; body: string; etag: string } | null = null;
  app.get('/v1/list/community', async (request, reply) => {
    if (!cached || clock().getTime() - cached.at > LIST_CACHE_MS) {
      const list = await community.list();
      cached = { at: clock().getTime(), body: JSON.stringify(list), etag: `"${keyedHash('', 'etag', JSON.stringify(list.sites)).slice(0, 32)}"` };
    }
    reply.header('etag', cached.etag).header('cache-control', 'public, max-age=60');
    if (request.headers['if-none-match'] === cached.etag) return reply.status(304).send();
    return reply.type('application/json').send(cached.body);
  });

  app.get('/v1/list/feed', async (request, reply) => {
    const file = feed.file();
    if (!file) return reply.status(503).send({ error: 'not-ready', message: 'The phishing list is not loaded yet.' });
    reply.header('etag', file.etag).header('cache-control', 'public, max-age=3600');
    if (request.headers['if-none-match'] === file.etag) return reply.status(304).send();
    return reply.type('text/plain').header('content-encoding', 'gzip').send(file.body);
  });

  app.get<{ Params: { prefix: string } }>('/v1/range/:prefix', {
    schema: { params: { type: 'object', properties: { prefix: { type: 'string', pattern: '^[0-9a-f]{4}$' } } } },
  }, async (request, reply) => {
    reply.header('cache-control', 'public, max-age=30');
    return { sites: await community.byHashPrefix(request.params.prefix) };
  });

  app.get('/v1/challenge', { config: perHour(60) }, async () => community.challenge());

  app.post<{ Body: { challenge: string; nonce: number } }>('/v1/installs', {
    // Many phones share one address on Indian mobile networks, so this stays generous.
    config: perHour(30),
    schema: { body: { type: 'object', required: ['challenge', 'nonce'], properties: { challenge: { type: 'string', maxLength: 200 }, nonce: { type: 'integer', minimum: 0 } } } },
  }, async (request, reply) => reply.status(201).send(await community.register(request.body.challenge, request.body.nonce)));

  type ReportBody = { site: string; kind: ReportKind; category?: Category | null; note?: string | null };
  app.put<{ Body: ReportBody }>('/v1/reports', {
    config: perHour(60),
    schema: {
      body: {
        type: 'object', required: ['site', 'kind'], additionalProperties: false,
        properties: {
          site: { type: 'string', maxLength: 300 },
          kind: { enum: ['danger', 'safe'] },
          category: { enum: [...Object.keys(CATEGORIES), null] },
          note: { type: ['string', 'null'], maxLength: MAX_NOTE_LENGTH },
        },
        if: { properties: { kind: { const: 'danger' } } },
        then: { required: ['category'], properties: { category: { enum: Object.keys(CATEGORIES) } } },
      },
    },
  }, async (request) => {
    const install = await signedIn(request);
    const { site, kind, category = null, note = null } = request.body;
    return community.report(install, networkFor(request), { key: site, kind, category, note });
  });

  app.delete<{ Querystring: { site: string } }>('/v1/reports', {
    schema: { querystring: { type: 'object', required: ['site'], properties: { site: { type: 'string', maxLength: 300 } } } },
  }, async (request, reply) => {
    await community.withdraw(await signedIn(request), request.query.site);
    return reply.status(204).send();
  });

  app.get('/v1/me/reports', async (request) => ({ reports: await community.reportsBy(await signedIn(request)) }));

  app.delete('/v1/me', async (request, reply) => {
    await community.forget(await signedIn(request));
    return reply.status(204).send();
  });

  app.get('/health', async () => {
    const totals = await community.totals();
    return { ok: true, listed: totals.listed, feed: feed.size };
  });

  // --- Public pages ---------------------------------------------------------

  app.get('/style.css', (_request, reply) => reply.type('text/css').header('cache-control', 'public, max-age=3600').send(css));
  app.get('/', async (_request, reply) => sendPage(reply, pages.home(await community.totals(), feed)));
  app.get('/privacy', (_request, reply) => sendPage(reply, pages.privacy(feed.name)));

  const readAddress = (text: string) => siteKey(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  app.get<{ Querystring: { u?: string } }>('/site', async (request, reply) => {
    const text = String(request.query.u ?? '').trim();
    const site = readAddress(text);
    if (!site.ok) return sendPage(reply, pages.message("That address can't be checked", 'Enter a public website such as example.com. Safe Surf leaves out social media profiles, because reports there would be about a person.', text));
    return sendPage(reply, pages.sitePage(site.key, await community.site(site.key), feed.name));
  });

  app.get<{ Querystring: { u?: string } }>('/dispute', (request, reply) => sendPage(reply, pages.disputeForm(String(request.query.u ?? ''))));
  app.post<{ Body: { site?: string; message?: string } }>('/dispute', { config: perHour(10) }, async (request, reply) => {
    const text = String(request.body?.site ?? '').trim();
    const reason = String(request.body?.message ?? '');
    const site = readAddress(text);
    try {
      const { ref } = await community.dispute(site.ok ? site.key : text, reason);
      return reply.redirect(`/dispute/${ref}`, 303);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return sendPage(reply.status(error.status), pages.disputeForm(text, error.message, reason));
    }
  });

  const showDispute = async (ref: string, reply: FastifyReply, checked?: boolean) => {
    const dispute = await community.disputeByRef(ref);
    if (!dispute) throw new Refused(404, 'not-found', 'This dispute link is wrong or no longer exists.');
    const site = parseSiteKey(dispute.site_key);
    return sendPage(reply, pages.disputePage(ref, dispute, Boolean(site && !site.page), checked));
  };
  app.get<{ Params: { ref: string } }>('/dispute/:ref', (request, reply) => showDispute(request.params.ref, reply));
  app.post<{ Params: { ref: string } }>('/dispute/:ref/verify', { config: perHour(30) }, async (request, reply) => {
    const verified = await community.verifyOwner(request.params.ref);
    return showDispute(request.params.ref, reply, verified);
  });

  // --- Moderation -----------------------------------------------------------

  const { adminPassword } = config;
  if (adminPassword) {
    // Changing the password or the secret signs everyone out.
    const sign = (expires: string) => keyedHash(config.secret, 'session', `${expires}\n${adminPassword}`);
    const same = (a: string, b: string) => timingSafeEqual(Buffer.from(keyedHash(config.secret, 'compare', a)), Buffer.from(keyedHash(config.secret, 'compare', b)));
    const isModerator = (request: FastifyRequest) => {
      const [expires = '', signature = ''] = (request.cookies['moderator'] ?? '').split('.');
      return Number(expires) > clock().getTime() && same(signature, sign(expires));
    };
    const cookieOptions = { path: '/moderate', httpOnly: true, sameSite: 'strict', secure: config.secureCookies } as const;

    app.get('/moderate', async (request, reply) =>
      isModerator(request) ? sendPage(reply, pages.moderate(await community.queue())) : sendPage(reply, pages.login(false)));

    app.post<{ Body: { password?: string } }>('/moderate/login', { config: perHour(10) }, async (request, reply) => {
      if (!same(String(request.body?.password ?? ''), adminPassword)) return sendPage(reply.status(401), pages.login(true));
      const expires = String(clock().getTime() + SESSION_HOURS * 3_600_000);
      return reply.setCookie('moderator', `${expires}.${sign(expires)}`, { ...cookieOptions, maxAge: SESSION_HOURS * 3_600 }).redirect('/moderate', 303);
    });

    app.post('/moderate/logout', async (_request, reply) => reply.clearCookie('moderator', cookieOptions).redirect('/moderate', 303));

    app.post<{ Body: { site?: string; action?: string; reason?: string } }>('/moderate/decide', async (request, reply) => {
      if (!isModerator(request)) throw new Refused(401, 'signed-out', 'Sign in again.');
      const { site = '', action = '', reason = '' } = request.body ?? {};
      if (action !== 'listed' && action !== 'cleared') throw new Refused(400, 'bad-action', 'Choose one of the two buttons.');
      const parsed = readAddress(String(site).trim());
      await community.decide(parsed.ok ? parsed.key : '', action, String(reason));
      cached = null;
      return reply.redirect('/moderate', 303);
    });
  }

  return app;
}

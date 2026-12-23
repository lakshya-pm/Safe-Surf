/**
 * Turns EasyList and EasyPrivacy into rules the browser runs itself.
 *
 *   npm run lists:filters -- [easylist.txt] [easyprivacy.txt]
 *
 * Only network rules are converted. Element hiding, scriptlets and regular
 * expressions are skipped, and the counts are printed so nothing is hidden.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { FIRST_ALLOW_ID } from '../extension/src/lib/rule-ids.ts';

const SOURCES = {
  ads: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/thirdparties/easylist/easylist.txt',
  trackers: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/thirdparties/easylist/easyprivacy.txt',
};

/** Browsers guarantee an extension 30,000 static rules across its lists. */
const MAX_RULES = 15_000;

type Condition = {
  urlFilter?: string; requestDomains?: string[]; resourceTypes?: string[]; excludedResourceTypes?: string[];
  domainType?: string; initiatorDomains?: string[]; excludedInitiatorDomains?: string[]; isUrlFilterCaseSensitive?: boolean;
};
type Rule = { id: number; priority: number; action: { type: string }; condition: Condition };

const TYPES: Record<string, string> = {
  script: 'script', image: 'image', stylesheet: 'stylesheet', object: 'object', xmlhttprequest: 'xmlhttprequest',
  subdocument: 'sub_frame', ping: 'ping', websocket: 'websocket', media: 'media', font: 'font', other: 'other',
};
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

function convert(line: string): { allow: boolean; condition: Condition; host: string | null } | null {
  const allow = line.startsWith('@@');
  const body = allow ? line.slice(2) : line;
  const dollar = body.lastIndexOf('$');
  const pattern = dollar > 0 ? body.slice(0, dollar) : body;
  const options = dollar > 0 ? body.slice(dollar + 1).split(',') : [];
  // Anything outside plain ASCII, and regular expressions, can't be a urlFilter.
  if (/^\/.*\/$/.test(pattern) || /[^\x21-\x7e]/.test(pattern) || pattern.startsWith('||*') || pattern.replace(/[|*^]/g, '').length < 3) return null;

  const condition: Condition = {};
  const include: string[] = [];
  const exclude: string[] = [];
  for (const option of options) {
    const negated = option.startsWith('~');
    const name = negated ? option.slice(1) : option;
    if (name === 'third-party' || name === '3p') condition.domainType = negated ? 'firstParty' : 'thirdParty';
    else if (name === 'match-case') condition.isUrlFilterCaseSensitive = true;
    else if (TYPES[name]) (negated ? exclude : include).push(TYPES[name]!);
    else if (name === 'popup') continue;
    else if (name.startsWith('domain=')) {
      const domains = name.slice(7).split('|');
      const only = domains.filter((domain) => !domain.startsWith('~'));
      const except = domains.filter((domain) => domain.startsWith('~')).map((domain) => domain.slice(1));
      const usable = only.filter((domain) => DOMAIN.test(domain));
      if (only.length && !usable.length) return null;
      if (except.some((domain) => !DOMAIN.test(domain))) return null;
      if (usable.length) condition.initiatorDomains = usable;
      if (except.length) condition.excludedInitiatorDomains = except;
    } else return null;
  }
  // A rule that only covers pop-up windows has nothing left to block here.
  if (options.includes('popup') && !include.length) return null;
  if (include.length) condition.resourceTypes = [...new Set(include)].sort();
  else if (exclude.length) condition.excludedResourceTypes = [...new Set([...exclude, 'main_frame'])].sort();

  const host = /^\|\|([a-z0-9.-]+)\^$/.exec(pattern)?.[1] ?? null;
  if (host && DOMAIN.test(host)) return { allow, condition, host };
  condition.urlFilter = pattern;
  return { allow, condition, host: null };
}

async function build(name: keyof typeof SOURCES, file: string | undefined) {
  const text = file ? await readFile(file, 'utf8') : await (await fetch(SOURCES[name])).text();
  const byHost = new Map<string, { allow: boolean; condition: Condition; hosts: Set<string> }>();
  const single = new Map<string, { allow: boolean; condition: Condition }>();
  let network = 0;
  let skipped = 0;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('!') || line.startsWith('[') || /#[@?$%]?#/.test(line)) continue;
    network++;
    const rule = convert(line);
    if (!rule) {
      skipped++;
      continue;
    }
    const { allow, condition, host } = rule;
    const signature = JSON.stringify([allow, condition]);
    if (host) {
      const group = byHost.get(signature) ?? { allow, condition, hosts: new Set() };
      group.hosts.add(host);
      byHost.set(signature, group);
    } else single.set(signature, { allow, condition });
  }
  const conditions = [
    ...[...byHost.values()].map(({ allow, condition, hosts }) => ({ allow, condition: { ...condition, requestDomains: [...hosts].sort() } })),
    ...single.values(),
  ];
  // Exceptions first: if a list ever outgrows its share, dropping one would break a site.
  conditions.sort((a, b) => Number(b.allow) - Number(a.allow));
  const rules: Rule[] = conditions.slice(0, MAX_RULES).map(({ allow, condition }, index) => ({
    id: allow ? FIRST_ALLOW_ID + index : index + 1, priority: allow ? 2 : 1, action: { type: allow ? 'allow' : 'block' }, condition,
  }));
  await writeFile(new URL(`../extension/rules/${name}.json`, import.meta.url), `[\n${rules.map((rule) => JSON.stringify(rule)).join(',\n')}\n]\n`);
  const hosts = [...byHost.values()].filter((group) => !group.allow).reduce((sum, group) => sum + group.hosts.size, 0);
  console.log(`${name}: ${network} network rules read, ${skipped} skipped, ${Math.max(0, conditions.length - MAX_RULES)} over the limit. ${rules.length} browser rules, ${hosts} blocked hosts.`);
}

await build('ads', process.argv[2]);
await build('trackers', process.argv[3]);

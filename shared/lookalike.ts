import { parse } from 'tldts';
import { BRANDS, VERIFIED_SUFFIXES, type Brand } from './brands.ts';
import { decodeLabel } from './punycode.ts';

export type Finding = { points: number; text: string };
export type Assessment = {
  /** clear: nothing. look: check the page for a password box. suspicious: warn. */
  level: 'clear' | 'look' | 'suspicious';
  points: number;
  reasons: string[];
};

export const SUSPICIOUS_AT = 4;
const LOOK_AT = 2;

const RISK_WORDS = new Set([
  'login', 'signin', 'logon', 'verify', 'verification', 'secure', 'security', 'update', 'account', 'accounts',
  'auth', 'confirm', 'kyc', 'ekyc', 'otp', 'netbanking', 'banking', 'wallet', 'refund', 'reward', 'rewards',
  'claim', 'gift', 'bonus', 'prize', 'cashback', 'offer', 'offers', 'support', 'helpdesk', 'helpline', 'help',
  'customer', 'care', 'customercare', 'service', 'unlock', 'suspended', 'recovery', 'restore', 'billing',
  'invoice', 'payment', 'pay', 'loan', 'apk', 'airdrop', 'connect', 'validate', 'reactivate', 'delivery', 'track',
]);

/** Endings that are cheap to register in bulk and common in phishing feeds. */
const CHEAP_ENDINGS = new Set([
  'xyz', 'top', 'click', 'icu', 'buzz', 'cfd', 'sbs', 'cyou', 'rest', 'bond', 'shop', 'store', 'online', 'site',
  'live', 'info', 'vip', 'win', 'loan', 'monster', 'quest', 'lol', 'tk', 'ml', 'ga', 'cf', 'gq', 'cc', 'support',
]);

/** Letters from other alphabets, and digits, that look like Latin letters. */
const LOOKS_LIKE: Record<string, string> = {
  а: 'a', ɑ: 'a', α: 'a', е: 'e', ε: 'e', ё: 'e', о: 'o', ο: 'o', σ: 'o', р: 'p', ρ: 'p', с: 'c', ϲ: 'c', у: 'y', γ: 'y',
  х: 'x', χ: 'x', і: 'i', ι: 'i', ı: 'i', ӏ: 'l', ⅼ: 'l', ј: 'j', ѕ: 's', һ: 'h', ԁ: 'd', ԛ: 'q', ԝ: 'w', ո: 'n', п: 'n',
  м: 'm', т: 't', к: 'k', κ: 'k', в: 'b', ь: 'b', ν: 'v', ѵ: 'v', ɡ: 'g', ց: 'g', ł: 'l', ø: 'o', đ: 'd',
  '0': 'o', '1': 'l', '3': 'e', '5': 's', '$': 's',
};

export function skeleton(text: string): string {
  const plain = [...text.normalize('NFKD').replace(/\p{M}/gu, '')].map((c) => LOOKS_LIKE[c] ?? c).join('');
  return plain.replaceAll('rn', 'm').replaceAll('vv', 'w');
}

/** True when the words differ by one missing, extra, changed or swapped letter. */
export function oneEditApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--;
    endB--;
  }
  const leftA = endA - start + 1;
  const leftB = endB - start + 1;
  if (leftA <= 1 && leftB <= 1) return true;
  return leftA === 2 && leftB === 2 && a[start] === b[endB] && a[endA] === b[start];
}

const SPLIT_ENDING = /^(com|org|gov|uk|in|de|fr)-/;
/** Everyday subdomains, which say nothing about who a site pretends to be. */
const PLAIN_LABEL = /^(www\d*|m|app|apps|api|my|mail|shop|store|blog|news|auth|login|secure|portal|locations|system|read)$/;

const BRAND_WORDS = BRANDS.flatMap((brand) => brand.words.map((word) => ({ brand, word, plain: skeleton(word) })));
const DECOYS = BRANDS.flatMap((brand) => brand.domains.filter((domain) => domain.includes('.')).map((domain) => ({ brand, domain })));
const officialDomains = new Set(BRANDS.flatMap((brand) => brand.domains));

/**
 * Judges a hostname only. Nothing leaves the device. `isPopular` stops
 * well-known sites from being questioned.
 */
export function assessHost(host: string, isPopular: (domain: string) => boolean): Assessment {
  const parsed = parse(host, { allowPrivateDomains: true });
  const domain = parsed.domain;
  const suffix = parsed.publicSuffix ?? '';
  if (!domain || !(parsed.isIcann || parsed.isPrivate)) return clear();
  if (isOfficial(host, domain, suffix) || isPopular(domain)) return clear();

  const name = domain.slice(0, -suffix.length - 1);
  const labels = host.slice(0, -suffix.length - 1).split('.').map(decodeLabel);
  const readableName = decodeLabel(name);
  const words = labels.flatMap((label) => label.split(/[-_]/)).filter(Boolean);
  const findings: Finding[] = [];

  const split = labels.length > 1 && !PLAIN_LABEL.test(labels.at(-2)!) ? SPLIT_ENDING.exec(name) : null;
  if (split) {
    // "gov.uk-renewal.top" and "sbi.co.in-kyc.xyz" hide the real ending behind a hyphen.
    findings.push({ points: 4, text: `The address is written to look like ${labels.at(-2)}.${split[1]}, but the site is really ${name}.${suffix}.` });
  }
  const brand = findBrand(readableName, labels, words, suffix);
  if (brand) {
    findings.push(brand.finding);
    if (words.some((word) => RISK_WORDS.has(word)) || brand.riskInside) {
      findings.push({ points: 2, text: 'The address pairs that name with words scams use, such as "login" or "KYC".' });
    }
    if (parsed.isPrivate) findings.push({ points: 1, text: 'It is on a free hosting service where anyone can publish.' });
    if (CHEAP_ENDINGS.has(suffix)) findings.push({ points: 1, text: `Addresses ending in .${suffix} are cheap and often used for scams.` });
  }

  const points = findings.reduce((sum, finding) => sum + finding.points, 0);
  return {
    level: points >= SUSPICIOUS_AT ? 'suspicious' : points >= LOOK_AT ? 'look' : 'clear',
    points,
    reasons: findings.map((finding) => finding.text),
  };
}

/** Raises a borderline address when the page itself asks for secrets. */
export function withPageSignals(assessment: Assessment, page: { password: boolean; card: boolean }): Assessment {
  if (assessment.level !== 'look' || !(page.password || page.card)) return assessment;
  const asks = page.password ? 'a password' : 'card details';
  return { level: 'suspicious', points: assessment.points + 2, reasons: [...assessment.reasons, `The page asks for ${asks}.`] };
}

const clear = (): Assessment => ({ level: 'clear', points: 0, reasons: [] });

function isOfficial(host: string, domain: string, suffix: string): boolean {
  if (officialDomains.has(domain) || officialDomains.has(suffix)) return true;
  return VERIFIED_SUFFIXES.some((verified) => host.endsWith(`.${verified}`));
}

function findBrand(name: string, labels: string[], words: string[], suffix: string): { finding: Finding; riskInside: boolean } | null {
  // "paypal.com.account-check.xyz": the real address used as decoration.
  const hostText = `.${labels.join('.')}.`;
  for (const { brand, domain } of DECOYS) {
    if (hostText.includes(`.${domain}.`)) {
      return found(brand, 4, `The address starts like ${domain}, but the site is really ${name}.${suffix}.`);
    }
  }
  const plainName = skeleton(name);
  for (const { brand, word, plain } of BRAND_WORDS) {
    const borrowed = `The address uses the name of ${brand.name}, but isn't one of its known sites.`;
    if (word.length >= 5 && name !== word && plainName === plain) {
      return found(brand, 4, `The address uses look-alike characters to imitate ${brand.name}.`);
    }
    if (name === word) {
      // The same name on a country ending is often the real company abroad.
      return found(brand, suffix.length === 2 || suffix.includes('.') ? 2 : 3, borrowed);
    }
    if (words.includes(word)) return found(brand, 2, borrowed);
    if (word.length >= 6) {
      const container = words.find((candidate) => candidate.includes(word));
      if (container) return found(brand, 2, borrowed, RISK_WORDS.has(container.replace(word, '')));
      if (word.length >= 7 && oneEditApart(name, word)) return found(brand, 3, `The address is one letter away from ${brand.name}.`);
    }
  }
  return null;
}

const found = (brand: Brand, points: number, text: string, riskInside = false) => ({ brand, finding: { points, text }, riskInside });

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { domainToUnicode } from 'node:url';
import { test } from 'node:test';
import { checkWork, sha256Hex, solveWork } from '../../shared/hash.ts';
import { assessHost, oneEditApart, withPageSignals } from '../../shared/lookalike.ts';
import { decodeLabel } from '../../shared/punycode.ts';
import { scrub } from '../../shared/scrub.ts';

const nothingPopular = () => false;
const level = (host: string) => assessHost(host, nothingPopular).level;

test('hashing matches the standard library, and work can be solved and checked', async () => {
  assert.equal(sha256Hex('example.com'), createHash('sha256').update('example.com').digest('hex'));
  const nonce = await solveWork('challenge', 10);
  assert.ok(checkWork('challenge', nonce, 10));
  assert.ok(!checkWork('other', nonce, 10) || !checkWork('another', nonce, 10));
});

test('punycode decoding agrees with Node', () => {
  for (const host of ['xn--pypal-4ve.com', 'xn--80ak6aa92e.com', 'xn--mnchen-3ya.de', 'xn--h2brj9c.in', 'xn--fiqs8s.cn']) {
    assert.equal(host.split('.').map(decodeLabel).join('.'), domainToUnicode(host));
  }
});

test('notes lose links, emails, UPI IDs and long numbers', () => {
  assert.equal(scrub('Paid 499 to shop@okaxis, call +91 98765 43210'), 'Paid 499 to [email or UPI ID] call [number]');
  assert.equal(scrub('see https://x.com/?me=1 card 4111-1111-1111-1111'), 'see [link] card [number]');
  assert.equal(scrub('OTP was 482913'), 'OTP was [number]');
});

test('imitations of known names are suspicious', () => {
  for (const host of [
    'paypal.com.account-check.xyz', 'xn--pypal-4ve.com', 'paypa1.com', 'sbi-kyc.xyz', 'hdfcbank-login.web.app',
    'flipkart-offers.shop', 'login.microsoftonline.com.evil.net', 'gov.uk-renewal.top',
  ]) assert.equal(level(host), 'suspicious', host);
});

test('the real sites and ordinary words are left alone', () => {
  for (const host of [
    'www.onlinesbi.sbi', 'sbi.bank.in', 'retail.sbi.bank.in', 'uidai.gov.in', 'www.paypal.com', 'pineapple.com',
    'example.com', 'metalworks.in', 'jiofoods.com', 'amazonaws.com', 'shop.in-n-out.com',
  ]) assert.equal(level(host), 'clear', host);
});

test('a borderline address becomes suspicious only when the page asks for secrets', () => {
  const borderline = assessHost('paytm-guide.com', nothingPopular);
  assert.equal(borderline.level, 'look');
  assert.equal(withPageSignals(borderline, { password: false, card: false }).level, 'look');
  assert.equal(withPageSignals(borderline, { password: true, card: false }).level, 'suspicious');
  const plain = assessHost('example.com', nothingPopular);
  assert.equal(withPageSignals(plain, { password: true, card: true }).level, 'clear');
});

test('one-letter differences', () => {
  assert.ok(oneEditApart('netflix', 'netfix'));
  assert.ok(oneEditApart('netflix', 'nteflix'));
  assert.ok(oneEditApart('netflix', 'netflixx'));
  assert.ok(!oneEditApart('netflix', 'netflix'));
  assert.ok(!oneEditApart('netflix', 'nexflax'));
});

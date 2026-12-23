import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSiteKey, siteKey } from '../../shared/site-key.ts';

const key = (url: string) => {
  const result = siteKey(url);
  return result.ok ? result.key : `(${result.reason})`;
};

test('a site is its registrable domain, without anything private from the address', () => {
  assert.equal(key('https://user:pw@www.login.example.co.in:8443/account?token=secret#top'), 'example.co.in');
  assert.equal(key('http://EXAMPLE.com./'), 'example.com');
  assert.equal(key('https://xn--pypal-4ve.com/'), 'xn--pypal-4ve.com');
});

test('customers of a hosting service are separate sites', () => {
  assert.equal(key('https://evil.web.app/x'), 'evil.web.app');
  assert.equal(key('https://a.evil.weebly.com/x'), 'evil.weebly.com');
  assert.equal(key('https://evil.my.canva.site/'), 'evil.my.canva.site');
  assert.equal(key('https://weebly.com/'), '(platform)');
  assert.equal(key('https://web.app/'), '(platform)');
});

test('pages on shared platforms are reported one at a time', () => {
  assert.equal(key('https://docs.google.com/forms/d/e/1FAI/viewform?entry.1=me'), 'docs.google.com/forms/d/e/1FAI');
  assert.equal(key('https://sites.google.com/view/sbi-kyc/home'), 'sites.google.com/view/sbi-kyc');
  assert.equal(key('https://www.github.com/someone/tool/releases'), 'github.com/someone/tool');
  assert.equal(key('https://docs.google.com/'), '(platform)');
});

test('people, local addresses and browser pages are not sites', () => {
  assert.equal(key('https://www.instagram.com/someone'), '(profile)');
  assert.equal(key('https://t.me/someone'), '(profile)');
  for (const url of ['http://localhost:3000', 'http://192.168.1.1/', 'http://10.0.0.1', 'http://[::1]/', 'chrome://settings', 'file:///etc/hosts', 'http://intranet/', 'nonsense']) {
    assert.equal(key(url), '(unsupported)', url);
  }
  assert.equal(key('http://93.184.216.34/pay'), '93.184.216.34');
});

test('only exact keys are accepted back', () => {
  assert.ok(parseSiteKey('example.com'));
  assert.ok(parseSiteKey('docs.google.com/forms/d/e/1FAI'));
  for (const bad of ['www.example.com', 'example.com/', 'example.com/path', 'Example.com', 'com', '', 'example.com?x', 'a b.com']) assert.equal(parseSiteKey(bad), null, bad);
});

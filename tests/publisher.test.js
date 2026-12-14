// 0.5.1 publisher regression tests (Node built-ins only; no browser/network needed).
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const sourceFile = path.join(__dirname, '../content.js');
let code = fs.readFileSync(path.join(__dirname, '../genre_mapper.js'), 'utf8') + '\n' + fs.readFileSync(sourceFile, 'utf8');
const insertionPoint = '  /* -------------------- main -------------------- */';
assert(code.includes(insertionPoint));
code = code.replace(insertionPoint,
  '  globalThis.D2DTest = { readDiscogsLabel, extractDiscogsLabel, findDoubanPublisherField, fillDoubanPublisher };\n' + insertionPoint);

const doc = {
  body: { innerText: '', appendChild: () => {} },
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  createElement: (name) => {
    const el = { value: '', style: {}, set innerHTML(s) { this.value = s.replace(/&amp;/g, '&'); } };
    return el;
  }
};
class FakeInput {
  constructor() { this.value = ''; this.disabled = false; this.readOnly = false; this.events = []; }
  matches() { return true; }
  focus() { this.focused = true; }
  dispatchEvent(ev) { this.events.push(ev.type); return true; }
}
class FakeTextarea extends FakeInput {}
class FakeEvent { constructor(type) { this.type = type; } }
const ctx = {
  document: doc,
  location: { hostname: 'test.invalid', pathname: '/', href: 'http://test.invalid/' },
  console: { log: () => {}, info: () => {}, warn: () => {}, debug: () => {}, error: console.error },
  HTMLInputElement: FakeInput,
  HTMLTextAreaElement: FakeTextarea,
  KeyboardEvent: FakeEvent,
  Event: FakeEvent,
  setTimeout: (fn) => { fn(); return 1; },
  URL,
};
vm.runInNewContext(code, ctx, { filename: 'content.js' });
const { readDiscogsLabel, extractDiscogsLabel, findDoubanPublisherField, fillDoubanPublisher } = ctx.D2DTest;

function assertLabel(label, expected) { assert.equal(label, expected); }

// Discogs: correctly prefer the label link over catalogue number or raw field text.
assertLabel(readDiscogsLabel({ querySelector: () => ({ textContent: 'Stones Throw Records' }) },
  'Stones Throw Records – STH2065'), 'Stones Throw Records');
assertLabel(readDiscogsLabel(null, 'Label: Blue Note Records – BST 84178'), 'Blue Note Records');
assertLabel(readDiscogsLabel(null, 'Labels: A&M Records, Inc. – 1234'), 'A&M Records, Inc.');

// A newer Discogs layout: label anchors can be nested inside release header.
const labelLink = { textContent: 'Warp Records' };
const container = { querySelectorAll: () => [], querySelector: () => labelLink };
doc.querySelector = (selector) => selector === '#release-header' ? container : null;
assertLabel(extractDiscogsLabel(), 'Warp Records');

// HTML microdata fallback if no visible release-header label link.
doc.querySelector = () => null;
doc.querySelectorAll = (selector) => selector.includes('ld+json') ? [{textContent: '{"@type":"MusicRelease","recordLabel":{"name":"Sub Pop"}}'}] : [];
assertLabel(extractDiscogsLabel(), 'Sub Pop');

// Douban: find by visible semantic caption instead of assuming the legacy #p_50 selector.
const publisherInput = new FakeInput();
const wrongLegacyInput = new FakeInput();
const row = { querySelectorAll: () => [publisherInput] };
const heading = { textContent: '出版者：', htmlFor: '', closest: () => row, parentElement: row };
doc.querySelectorAll = (selector) => selector.startsWith('label,') ? [heading] : [];
doc.querySelector = (selector) => selector.includes('p_50') ? wrongLegacyInput : null;
assert.equal(findDoubanPublisherField(), publisherInput);

(async () => {
  const result = await fillDoubanPublisher({ label: 'K-Def Records' });
  assert.equal(result, true);
  assert.equal(publisherInput.value, 'K-Def Records');
  assert(publisherInput.events.includes('input'));
  assert.equal(wrongLegacyInput.value, '');
  assert.equal(await fillDoubanPublisher({ source: 'bandcamp', label:'' }), true);
  assert.equal(publisherInput.value, 'Self-Released');
  assert.equal(await fillDoubanPublisher({ source: 'discogs', label:'' }), true);
  assert.equal(publisherInput.value, 'Self-Released');
  console.log('publisher.test.js: 9 checks passed');
})().catch((e) => { console.error(e); process.exitCode = 1; });

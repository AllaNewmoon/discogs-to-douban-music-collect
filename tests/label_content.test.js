// Local DOM-selection and default-label fallback tests; no network, no jsdom needed.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, '../genre_mapper.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, '../content.js'), 'utf8');
const injection = '  /* -------------------- main -------------------- */';
assert(source.includes(injection));
const code = source.replace(injection,
  '  globalThis.__D2DTest = { extractDiscogsLabel, isDiscogsLabelHeading, resolveMissingDiscogsLabel };\n' + injection);
const document = {
  body: {innerText: '', appendChild:()=>{}},
  querySelector:()=>null,
  querySelectorAll:()=>[],
  createElement:()=>({set innerHTML(v){this.value = v.replace(/&amp;/g, '&');}, value:''})
};
let api = {ok:false,error:'HTTP 403'};
let prompted = 0;
const ctx = {
  document,
  console: {log:()=>{},warn:()=>{},debug:()=>{}},
  location: {hostname:'example.invalid', pathname:'/release/1', href:'https://www.discogs.com/release/1'},
  window: {prompt:()=>{prompted++;throw Error('Unexpected label prompt');}},
  chrome: {runtime:{sendMessage:(msg,cb)=>{assert.equal(msg.type,'GET_DISCOGS_LABEL');cb(api);}}},
  setTimeout: ()=>{},
  URL
};
vm.runInNewContext(code,ctx);
const {extractDiscogsLabel,isDiscogsLabelHeading,resolveMissingDiscogsLabel} = ctx.__D2DTest;
(async()=>{
  assert(isDiscogsLabelHeading('Label:'));
  assert(isDiscogsLabelHeading('厂牌：'));
  assert(!isDiscogsLabelHeading('Label: Fake Record Company'));
  assert(!isDiscogsLabelHeading('Covers:'));

  // Modern div layout: key and value are siblings, label link nested.
  const link = { textContent: 'Stones Throw Records' };
  const value = { querySelector:()=>link, textContent:'Stones Throw Records' };
  const row = {querySelector:()=>null, textContent:'厂牌： Stones Throw Records'};
  const heading = {textContent:'厂牌：', nextElementSibling:value, closest:()=>row, parentElement:row};
  const region = {querySelector:()=>null, querySelectorAll:()=>[heading]};
  document.querySelector = sel => sel === '#release-header' ? region : null;
  assert.equal(extractDiscogsLabel(),'Stones Throw Records');

  // Fallback works if the selected release has API data (without prompting).
  document.querySelector = ()=>null;
  document.querySelectorAll = ()=>[];
  api = {ok:true,label:'Blue Note Records',source:'api:release'};
  const draft = {label:''};
  let result = await resolveMissingDiscogsLabel(draft);
  assert.equal(result.label, 'Blue Note Records');
  assert.equal(draft.label,'Blue Note Records');
  assert.equal(prompted,0);

  // Missing from both page and API: use the default without a prompt.
  api = {ok:false,error:'HTTP 403'};
  const otherDraft = {label:''};
  result = await resolveMissingDiscogsLabel(otherDraft);
  assert.equal(result.label, 'Self-Released');
  assert.equal(result.source,'default');
  assert.equal(otherDraft.labelIsDefault,true);
  assert.equal(prompted,0);
  // Existing labels are preserved, with no API request or prompt.
  const existing = {label:'A&M Records, Inc.'};
  result = await resolveMissingDiscogsLabel(existing);
  assert.equal(result.source,'page');
  assert.equal(existing.label,'A&M Records, Inc.');
  assert.equal(prompted,0);
  console.log('label_content.test.js: default fallback checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});

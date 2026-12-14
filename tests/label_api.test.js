// Verify Discogs API fallback in the MV3 background service worker without calling network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8');
let requests = [];
const responses = new Map();
const context = {
  URL,
  AbortController,
  setTimeout,
  clearTimeout,
  chrome: {
    runtime: { onMessage: { addListener: () => {} } },
    storage: {local: {}}, downloads: {}
  },
  fetch: async (url, opts) => {
    requests.push({url, opts});
    const response = responses.get(url);
    if (!response) return {ok:false,status:404};
    if (response.error) return {ok:false,status:response.error};
    return {ok:true,json:async()=>response.body};
  }
};
vm.runInNewContext(source + '\nglobalThis.__api = {parseDiscogsResource, getDiscogsLabel};', context);
const {getDiscogsLabel, parseDiscogsResource} = context.__api;
(async()=>{
  assert.equal(parseDiscogsResource('https://www.discogs.com/release/123-Album').id, '123');
  assert.equal(parseDiscogsResource('https://www.discogs.com/master/456-Album').type, 'master');
  assert.equal(parseDiscogsResource('https://evil.com/release/123'), null);
  assert.equal(parseDiscogsResource('https://www.discogs.com/artist/123'), null);
  assert.equal((await getDiscogsLabel('https://evil.com/release/123')).ok, false);
  assert.equal(requests.length, 0, 'Invalid URL must not fetch');
  responses.set('https://api.discogs.com/releases/123', {body: {
    labels: [{name:'Blue Note Records',catno:'BST-123'}, {name:'EMI',catno:'2'}],
    companies: [{name:'Unrelated Manufacturing'}]
  }});
  let r = await getDiscogsLabel('https://www.discogs.com/release/123-Album');
  assert.equal(r.label, 'Blue Note Records');
  assert.equal(r.releaseId, '123');
  assert.equal(r.labels.length, 2);
  responses.set('https://api.discogs.com/masters/456', {body: {main_release: '123'}});
  r = await getDiscogsLabel('https://www.discogs.com/master/456-Album');
  assert.equal(r.label, 'Blue Note Records');
  assert.equal(r.source, 'api:master-main-release');
  responses.set('https://api.discogs.com/releases/777', {body: {labels: [{name:'Not On Label (Artist Self-released)'}]}});
  r = await getDiscogsLabel('https://www.discogs.com/release/777');
  assert.equal(r.label, 'Not On Label (Artist Self-released)');
  responses.set('https://api.discogs.com/releases/789', {body: {labels: [], companies:[{name:'A Publishing Co'}]}});
  r = await getDiscogsLabel('https://www.discogs.com/release/789');
  assert.equal(r.ok, false, 'Do not guess based on unrelated companies');
  responses.set('https://api.discogs.com/releases/444', {error:403});
  r = await getDiscogsLabel('https://www.discogs.com/release/444');
  assert.equal(r.ok, false, 'API failure must remain recoverable');
  assert(requests.every(x=>x.opts.credentials === 'omit'));
  console.log('label_api.test.js: 12 checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});

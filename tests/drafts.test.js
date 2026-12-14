const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const code = fs.readFileSync(path.join(__dirname,'..','background.js'),'utf8');
const saved = new Map();
let listener;
let i = 0;
const downloads = [];
const ctx = {
  URL, AbortController, setTimeout,clearTimeout,Date, Math,
  chrome: {
    runtime: { onMessage: { addListener: fn => {listener = fn;} } },
    storage: { local: {
      async set(obj) {for(const [k,v] of Object.entries(obj))saved.set(k,v);},
      async get(keys) {return Object.fromEntries(keys.map(k=>[k,saved.get(k)]));},
      async remove(keys) {for(const k of Array.isArray(keys)?keys:[keys])saved.delete(k);}
    } }, downloads: { async download(item) {downloads.push(item);return 101;} },
  },
  fetch: () => { throw Error('Unexpected network request'); },
};
vm.runInNewContext(code,ctx);
async function send(msg) {
  return new Promise(resolve=>{ listener(msg,{url:msg?.draft?.url},resolve); });
}
(async()=>{
 const a = await send({type:'SAVE_DRAFT',draft:{source:'discogs',url:'https://www.discogs.com/release/111',album:'A'}});
 const b = await send({type:'SAVE_DRAFT',draft:{source:'bandcamp',url:'https://artist.bandcamp.com/album/b',album:'B'}});
 assert(a.ok && b.ok && a.draftId !== b.draftId);
 const getA = await send({type:'GET_DRAFT',draftId:a.draftId});
 const getB = await send({type:'GET_DRAFT',draftId:b.draftId});
 assert.equal(getA.draft.album,'A');
 assert.equal(getA.draft.label,'Self-Released');
 assert.equal(getA.draft.labelIsDefault,true);
 assert.equal(getB.draft.album,'B');
 assert.equal(getB.draft.source,'bandcamp');
 assert.equal(getB.draft.label,'Self-Released');
 assert.equal(getB.draft.labelIsDefault,true);
 const c=await send({type:'SAVE_DRAFT',draft:{source:'bandcamp',album:'C',label:'Blue Note'}});
 const getC=await send({type:'GET_DRAFT',draftId:c.draftId});
 assert.equal(getC.draft.label,'Blue Note');
 assert.equal(getC.draft.labelIsDefault,undefined);
 const dl=await send({type:'DOWNLOAD_COVER',url:'https://f4.bcbits.com/img/a123_10.jpg',filename:'Alpha - Artist.jpg'});
 assert.equal(dl.ok,true);
 assert.equal(dl.downloadId,101);
 assert.equal(JSON.stringify(downloads),JSON.stringify([{url:'https://f4.bcbits.com/img/a123_10.jpg',filename:'Alpha - Artist.jpg',saveAs:false}]));
 assert.equal(getA.draft.draftId,a.draftId);
 await send({type:'CLEAR_DRAFT',draftId:a.draftId});
 assert.equal((await send({type:'GET_DRAFT',draftId:a.draftId})).draft,null);
 assert.equal((await send({type:'GET_DRAFT',draftId:b.draftId})).draft.album,'B');
 assert.equal((await send({type:'GET_DRAFT',draftId:'../../bad'})).ok,false);
 assert.equal((await send({type:'SAVE_DRAFT',draft:{source:'unsafe'}})).ok,false);
 // Legacy drafts from 0.5.2 remain readable in absence of new draftId.
 saved.set('d2d_music_draft',{album:'Legacy'});
 assert.equal((await send({type:'GET_DRAFT'})).draft.album,'Legacy');
 await send({type:'CLEAR_DRAFT'});
 assert.equal((await send({type:'GET_DRAFT'})).draft,null);
 console.log('drafts.test.js: draft isolation, both-source fallback and cover download checks PASS');
})().catch(err=>{console.error(err);process.exitCode=1;});

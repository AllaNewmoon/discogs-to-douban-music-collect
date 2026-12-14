const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const genre=fs.readFileSync(path.join(__dirname,'..','genre_mapper.js'),'utf8');
const parser=fs.readFileSync(path.join(__dirname,'..','bandcamp_page_parser.js'),'utf8');
const ctx={URL};vm.runInNewContext(genre,ctx);vm.runInNewContext(parser,ctx);
const {resolveBandcampFirstTag}=ctx.D2DGenres;
for(const [tags,category] of [
 [['hip-hop','jazz'],'Hip Hop'],[['jazz','boom bap'],'Jazz'],
 [['boom bap','country'],'Hip Hop'],[['house','hip hop'],'Electronic'],
 [['ambient','rap'],'Electronic'],[['new york','hip hop'],''],
 [['jazz rap','rock'],'Hip Hop'],[['neo-soul','electronic'],'Funk/Soul/R&B'],
 [['unknown-test-tag','jazz'],''],[['bossa nova','hip hop'],'World Music'],
 [['post punk','jazz'],'Rock']
]) assert.equal(resolveBandcampFirstTag(tags).category,category,JSON.stringify(tags));
assert.equal(ctx.D2DBandcampPage.readableDate('released February 29, 2024'),'2024-02-29');
assert.equal(ctx.D2DBandcampPage.readableDate('released February 29, 2023'),'');
assert.equal(ctx.D2DBandcampPage.readableDate('2026-11-10'),'2026-11-10');
// Label fallback is limited to Bandcamp collection, never replacing an explicit publisher.
function fakeDoc(credits = '') {
  const nodes = {
    '#name-section h2.trackTitle, #trackInfo h2.trackTitle, .trackTitle[itemprop="name"], #trackInfoInner .trackTitle': {textContent: 'Example Album'},
    '#name-section h3, #trackInfo h3': {textContent: 'by The Example Artist'},
    '.tralbum-credits': {innerText: credits, textContent: credits}
  };
  return {
    querySelector(selector) {return nodes[selector] || null;},
    querySelectorAll() {return [];},
    body: {innerText: credits}
  };
}
const extract = ctx.D2DBandcampPage.extractPage;
const missing = extract(fakeDoc('released November 10, 2026'), 'https://example.bandcamp.com/album/test', 'album');
assert.equal(missing.label,'Self-Released');
assert.equal(missing.labelIsDefault,true);
assert.equal(missing.labelConfirmedUnknown,false);
assert.equal(missing.source,'bandcamp');
const actual = extract(fakeDoc('released November 10, 2026\nLabel: Stones Throw Records'), 'https://example.bandcamp.com/album/test', 'album');
assert.equal(actual.label,'Stones Throw Records');
assert.equal(actual.labelIsDefault,false);
ctx.D2DBandcampPaste={extractUserPastedText(){return {label:'Brownswood Recordings'};}};
const fromFallback = extract(fakeDoc('released November 10, 2026'), 'https://example.bandcamp.com/track/test', 'track');
assert.equal(fromFallback.label,'Brownswood Recordings');
assert.equal(fromFallback.labelIsDefault,false);
const explicitWins = extract(fakeDoc('Label: Ninja Tune'), 'https://example.bandcamp.com/album/test', 'album');
assert.equal(explicitWins.label,'Ninja Tune');
// Cover URL discovery: prefer OG cover, resolve a relative thumbnail and
// safely reject non-http URLs, with art_id as a final offline fallback.
const cover = ctx.D2DBandcampPage.getCoverUrl;
function coverDoc(nodes) {
  return { querySelector(selector) { return nodes[selector] || null; } };
}
assert.equal(cover(coverDoc({
  'meta[property="og:image"]': { getAttribute: () => 'https://f4.bcbits.com/img/a123_10.jpg' },
  '#tralbumArt img, #album-art img, .album-art img': {getAttribute: () => '/smaller.jpg'}
}), 'https://artist.bandcamp.com/album/a', null, null), 'https://f4.bcbits.com/img/a123_10.jpg');
assert.equal(cover(coverDoc({
  '#tralbumArt img, #album-art img, .album-art img': {getAttribute: (key) => key === 'src' ? '/relative.jpg' : ''}
}), 'https://artist.bandcamp.com/album/a', null, null), 'https://artist.bandcamp.com/relative.jpg');
assert.equal(cover(coverDoc({
  '#tralbumArt img, #album-art img, .album-art img': {getAttribute: (key) => key === 'src' ? 'javascript:alert(1)' : ''}
}), 'https://artist.bandcamp.com/album/a', null, null), '');
assert.equal(cover(coverDoc({}), 'https://artist.bandcamp.com/album/a', { current: { art_id: 12345 } }, null), 'https://f4.bcbits.com/img/a12345_10.jpg');
assert.equal(ctx.D2DBandcampPage.detectedPublisher('N/A', 'unknown'), '');
assert.equal(ctx.D2DBandcampPage.detectedPublisher('none', 'Actual Label'), 'Actual Label');

console.log('bandcamp_auto.test.js: first-tag/date/publisher/cover checks PASS');

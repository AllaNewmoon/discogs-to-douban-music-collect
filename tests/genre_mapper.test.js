const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require('node:path').join(__dirname, '..', 'genre_mapper.js'), 'utf8');
const context = {};
vm.runInNewContext(source, context);
const { parseBandcampTags, resolveBandcampTags, resolveDoubanGenreCategory } = context.D2DGenres;
const testcases = [
  ['jazz, boom bap, hip hop, new york', 'Hip Hop'],
  ['Los Angeles, vinyl, instrumental hip hop, jazz', 'Hip Hop'],
  ['ambient, electronic, berlin', 'Electronic'],
  ['bossa nova, brazilian', 'World Music'],
  ['post-punk, indie rock', 'Rock'],
  ['neo soul, r&b', 'Funk/Soul/R&B'],
  ['dub, reggae', 'Reggae'],
  ['hip-hop, lo-fi hip hop', 'Hip Hop'],
  ['bedroom pop, indie pop', 'Pop'],
  ['hard bop, free jazz', 'Jazz'],
  ['field recordings, experimental', 'Experimental'],
  ['salsa, latin', 'World Music'],
  ['classical, baroque', 'Classical'],
  ['new york, vinyl, CD', ''],
  ['beats', ''],
  ['unknown made-up-tag', '']
];
for (const [tags, expected] of testcases) {
  const actual = resolveBandcampTags(tags).category;
  assert.equal(actual, expected, `Bandcamp ${tags}: expected ${expected}, got ${actual}`);
}
assert.equal(parseBandcampTags('Jazz Rap, Jazz Rap\nboom bap').length, 2, 'remove duplicate tags');
assert.equal(resolveDoubanGenreCategory({ genres: ['Hip Hop'],styles: ['Jazz Rap'] }), 'Hip Hop');
assert.equal(resolveDoubanGenreCategory({ genres: ['Folk, World, & Country'],styles: ['Bossa Nova'] }), 'World Music');
console.log('genre_mapper.test.js: 19 checks passed');

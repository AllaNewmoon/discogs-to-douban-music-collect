const assert = require('node:assert/strict');
const parser = require('../bandcamp_paste_parser.js');
let checks = 0;
function eq(actual, expected, why) { assert.deepEqual(actual, expected, why); checks++; }

const full = `Discover music\nBandcamp\n\nThe Midnight Study\nby A Tribe of Astronauts\n\nDigital Album\n\n1. First Light\n03:07\n2. Point of View\n04:15\n3. Outro 01:25\n\nreleased October 14, 2025\n\nabout\nA personal album description.\n\ncredits\nProduced by One Person\nMixed by Another Person\n\ntags\njazz rap\nboom bap\nhip hop\nBrooklyn\nlicense\nAll rights reserved\n`;
let parsed=parser.extractUserPastedText(full);
eq(parsed.album,'The Midnight Study','title from by-line');
eq(parsed.artists,['A Tribe of Astronauts'],'artist full original name');
eq(parsed.date,'2025-10-14');
eq(parsed.tracks,'1. First Light 03:07\n2. Point of View 04:15\n3. Outro 01:25');
eq(parsed.tags,['jazz rap','boom bap','hip hop','Brooklyn']);
eq(parsed.media,'Digital');
eq(parsed.credits,'Produced by One Person\nMixed by Another Person');
eq(parsed.label,'');

parsed=parser.extractUserPastedText(`Kenny's Tape\nby DJ /beats, beats/\nVinyl LP\nDigital Album\n1. Noise 04:02\n2. Echo 03:12\nreleased 5 November 2023\nLabel: Three Commas, Records\nTags: instrumental hip hop, chillhop, NYC`);
eq(parsed.album,"Kenny's Tape");
eq(parsed.artists,['DJ /beats, beats/']);
eq(parsed.date,'2023-11-05');
eq(parsed.label,'Three Commas, Records');
eq(parsed.media,'','ambiguous media must stay blank');
eq(parsed.mediaChoices,['Digital','Vinyl']);
eq(parsed.tags,['instrumental hip hop','chillhop','NYC']);

parsed=parser.extractUserPastedText(`Standalone One\nby Indie Artist\n1. Song Name 2:50\nreleased February 29, 2024`);
eq(parsed.tracks,'1. Song Name 2:50');
eq(parsed.date,'2024-02-29');
eq(parser.parseDate('released February 29, 2025'), '');
eq(parser.parseDate('released 2024'), '');
eq(parser.parseDate('released 2025-02-30'), '');
eq(parser.parseDate('released 2025/04/01'), '2025-04-01');

parsed=parser.extractUserPastedText(`An Album\nby Someone\n1. The Beginning\n2. A Song (Instrumental)\n3. Last Song\n\ntags\nambient\nexperimental\ncontact`);
eq(parsed.tracks,'1. The Beginning\n2. A Song (Instrumental)\n3. Last Song');
eq(parsed.tags,['ambient','experimental']);

parsed=parser.extractUserPastedText('This is unrelated text, no verified release details.');
eq(parsed.album,'');
eq(parsed.artists,[]);
eq(parsed.tracks,'');
eq(parsed.date,'');

// Input cannot be interpreted as arbitrary script or HTML. It is only plain text.
parsed=parser.extractUserPastedText('Sample\nby <img src=x onerror=alert(1)>\nreleased Jan 1, 2020');
eq(parsed.album,'Sample');
eq(parsed.date,'2020-01-01');

console.log(`paste_parser.test.js: ${checks} checks passed`);

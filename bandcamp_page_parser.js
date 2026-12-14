// D2D 0.7.0 — Bandcamp single-page extraction adapter.
// Only runs on the album/track page on which the user clicks Collect.
// Does not request other Bandcamp pages or bypass access controls.
(function (root) {
  'use strict';
  const tidy = value => String(value ?? '').replace(/[\u00a0\u200b-\u200d\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  const text = element => tidy(element?.textContent);
  const one = (doc, selectors) => doc.querySelector(selectors);
  const all = (doc, selectors) => Array.from(doc.querySelectorAll(selectors));

  function safeJSON(value) {
    try { return typeof value === 'string' && value.length < 1_500_000 ? JSON.parse(value) : null; }
    catch (_) { return null; }
  }

  function inPageData(doc) {
    const entry = one(doc, '[data-tralbum]');
    const tralbum = entry && safeJSON(entry.getAttribute('data-tralbum'));
    const ld = [];
    for (const script of all(doc, 'script[type="application/ld+json"]')) {
      const parsed = safeJSON(script.textContent);
      if (Array.isArray(parsed)) ld.push(...parsed);
      else if (parsed?.['@graph']) ld.push(...parsed['@graph']);
      else if (parsed) ld.push(parsed);
    }
    const music = ld.find(obj => /MusicAlbum|MusicRecording/i.test(String(obj?.['@type'] || ''))) || null;
    return { tralbum, music };
  }

  function fieldName(value) {
    if (typeof value === 'string') return tidy(value);
    return tidy(value?.name || value?.title || '');
  }

  function readableDate(value) {
    if (typeof value === 'number' && value > 1000000000 && value < 4102444800000) {
      const date = new Date(value < 10000000000 ? value * 1000 : value);
      return Number.isNaN(date.valueOf()) ? '' : date.toISOString().slice(0, 10);
    }
    const s = tidy(value);
    if (!s) return '';
    const iso = s.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
    if (iso) {
      const y=+iso[1], m=+iso[2], d=+iso[3];
      const dt = new Date(Date.UTC(y, m-1, d));
      if (dt.getUTCFullYear()===y && dt.getUTCMonth()===m-1 && dt.getUTCDate()===d)
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    // Explicit month and day only; never extrapolate from a bare year.
    const m = s.match(/\b(?:released|release(?:d|s| date)?|published|out on)?\s*:?\s*((?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4})\b/i);
    if (m) {
      const date = new Date(m[1]);
      if (Number.isNaN(date.valueOf())) return '';
      const day = +(m[1].match(/\b(\d{1,2}),?\s+\d{4}\b/)?.[1] || 0);
      return date.getUTCDate() === day ? date.toISOString().slice(0, 10) : '';
    }
    return '';
  }

  function getTags(doc) {
    // Preserve DOM display order. Do not include the navigation/menu's /tag/ links.
    const tags = all(doc, '.tralbum-tags a.tag, #tags a.tag, #tags a[href*="/tag/"], #tags a[href*="/discover/"], .tralbum-tags a[href*="/tag/"]')
      .map(text).filter(Boolean);
    const found = [];
    for (const tag of tags) if (!found.some(t => t.toLocaleLowerCase() === tag.toLocaleLowerCase())) found.push(tag);
    return found.slice(0, 80);
  }

  function getTitle(doc, kind, tralbum, music) {
    const title = text(one(doc, '#name-section h2.trackTitle, #trackInfo h2.trackTitle, .trackTitle[itemprop="name"], #trackInfoInner .trackTitle')) ||
      fieldName(tralbum?.current?.title) || fieldName(music) ||
      tidy(one(doc, 'meta[property="og:title"]')?.getAttribute('content')) || '';
    if (title) return title.replace(/\s*\|\s*Bandcamp\s*$/i, '').trim();
    return kind === 'album' ? '' : '';
  }

  function getArtist(doc, tralbum, music) {
    const h3 = one(doc, '#name-section h3, #trackInfo h3');
    const byline = text(h3).replace(/^by\s+/i, '');
    return byline || fieldName(music?.byArtist) ||
      tidy(tralbum?.artist) || tidy(tralbum?.current?.artist) ||
      text(one(doc, '#band-name-location .title, #band-name-location a'));
  }

  function formatDuration(value) {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      const n = Math.round(value), seconds = String(n % 60).padStart(2, '0');
      return n >= 3600 ? `${Math.floor(n/3600)}:${String(Math.floor(n%3600/60)).padStart(2,'0')}:${seconds}` : `${Math.floor(n/60)}:${seconds}`;
    }
    const s = tidy(value).replace(/[()]/g, '');
    return /^\d{1,2}:\d{2}(?::\d{2})?$/.test(s) ? s : '';
  }

  function getTracks(doc, kind, albumTitle, tralbum, music) {
    let tracks = [];
    const raw = Array.isArray(tralbum?.trackinfo) ? tralbum.trackinfo : [];
    if (raw.length) {
      tracks = raw.map((entry, index) => ({
        title: tidy(entry.title || entry.track_title),
        duration: formatDuration(entry.duration),
        number: Number(entry.track_num) || index + 1
      })).filter(entry => entry.title);
    }
    if (!tracks.length) {
      tracks = all(doc, '#track_table .track_row_view, #track_table tr.track_row_view, .track_list .track_row_view')
        .map((row, index) => ({
          title: text(one(row, '.track-title, .title, .title-col a')),
          duration: formatDuration(text(one(row, '.time, .time.secondaryText, .duration'))),
          number: index + 1
        })).filter(entry => entry.title);
    }
    if (!tracks.length && Array.isArray(music?.track?.itemListElement)) {
      tracks = music.track.itemListElement.map((item, index) => ({
        title: fieldName(item.item || item), duration: formatDuration(item.duration || item.item?.duration),
        number: Number(item.position) || index + 1
      })).filter(item => item.title);
    }
    if (kind === 'track') {
      const currentTitle = tidy(albumTitle).toLocaleLowerCase();
      const matched = tracks.find(entry => entry.title.toLocaleLowerCase() === currentTitle);
      tracks = matched ? [matched] : [{ title: albumTitle, duration: '', number: 1 }];
    }
    return tracks.slice(0, 150).map((entry, index) => `${index + 1}. ${entry.title}${entry.duration ? ' ' + entry.duration : ''}`).join('\n');
  }

  function explicitLabel(doc) {
    const el = one(doc, '.tralbum-credits');
    const creditText = String(el?.innerText || el?.textContent || '').replace(/\u00a0/g, ' ');
    const match = creditText.match(/(?:^|[\n.;])\s*(?:label|record label|publisher|published by|released by)\s*[:：]\s*([^\n.;]{2,100})/i);
    return match ? tidy(match[1]) : '';
  }

  function detectedPublisher(...candidates) {
    for (const candidate of candidates) {
      const publisher = tidy(candidate);
      // Blank/placeholder credits are not verified record labels.
      if (publisher && !/^(?:n\/?a|none|unknown|not (?:specified|available)|null|[-—–])$/i.test(publisher))
        return publisher;
    }
    return '';
  }

  function safeImageUrl(candidate, pageUrl) {
    if (typeof candidate !== 'string' || !candidate.trim()) return '';
    try {
      const resolved = new URL(candidate.trim(), pageUrl);
      if (!['https:', 'http:'].includes(resolved.protocol) || resolved.username || resolved.password) return '';
      return resolved.href;
    } catch (_) { return ''; }
  }

  function getCoverUrl(doc, pageUrl, tralbum, music) {
    const image = one(doc, '#tralbumArt img, #album-art img, .album-art img');
    const srcset = image?.getAttribute?.('srcset') || '';
    const srcsetBest = srcset.split(',').map(part => {
      const tokens = part.trim().split(/\s+/);
      return { url: tokens[0], width: +(tokens[1]?.match(/^(\d+)w$/)?.[1] || 0) };
    }).filter(item => item.url).sort((a, b) => b.width - a.width)[0]?.url || '';
    const artId = tralbum?.current?.art_id;
    // The page itself supplies art_id. Only use this URL pattern if neither
    // metadata nor visible artwork exposes a usable image address.
    const artIdUrl = /^\d{1,20}$/.test(String(artId || ''))
      ? `https://f4.bcbits.com/img/a${artId}_10.jpg` : '';
    const musicImage = typeof music?.image === 'string' ? music.image : music?.image?.contentUrl || music?.image?.url || '';
    const candidates = [
      one(doc, 'meta[property="og:image:secure_url"]')?.getAttribute('content'),
      one(doc, 'meta[property="og:image"]')?.getAttribute('content'),
      one(doc, 'meta[name="twitter:image"]')?.getAttribute('content'),
      musicImage,
      image?.getAttribute?.('data-original'),
      image?.getAttribute?.('data-src'),
      srcsetBest,
      image?.currentSrc,
      image?.getAttribute?.('src'),
      one(doc, '#tralbumArt a[href*=".bcbits.com/"]')?.getAttribute('href'),
      artIdUrl
    ];
    for (const candidate of candidates) {
      const url = safeImageUrl(candidate, pageUrl);
      if (url) return url;
    }
    return '';
  }

  function getMedia(doc) {
    // Choose Digital only when the page explicitly presents a digital release.
    const digital = one(doc, '.buyItemDigital, #digital, [data-test="digital-album"]');
    if (digital && /digital|download/i.test(text(digital))) return 'Digital';
    return '';
  }

  function extractPage(doc, url, kind) {
    const { tralbum, music } = inPageData(doc);
    // In DOM variants where structured nodes are missing, parse the visible
    // text directly, equivalent to the user's old Ctrl+A/Copy workflow but
    // without touching the system clipboard or opening a form.
    const visible = String(one(doc, '#trackInfo')?.innerText || doc.body?.innerText || '');
    const fallback = root.D2DBandcampPaste?.extractUserPastedText(visible) || {};
    const album = getTitle(doc, kind, tralbum, music) || fallback.album || '';
    const artist = getArtist(doc, tralbum, music) || fallback.artists?.[0] || '';
    const tags = getTags(doc);
    if (!tags.length && Array.isArray(fallback.tags)) tags.push(...fallback.tags);
    const resolved = root.D2DGenres.resolveBandcampFirstTag(tags);
    const credits = text(one(doc, '.tralbum-credits'));
    const releaseDateMatch = credits.match(/\breleased\s+((?:\w+\s+\d{1,2},?\s+\d{4})|(?:\d{4}-\d{1,2}-\d{1,2}))/i);
    const date = readableDate(releaseDateMatch?.[1]) || readableDate(tralbum?.current?.release_date) || readableDate(music?.datePublished) || fallback.date || '';
    // Bandcamp-only fallback: do not overwrite a real page/credits publisher.
    const detectedLabel = detectedPublisher(explicitLabel(doc), fallback.label);
    const label = detectedLabel || 'Self-Released';
    const media = getMedia(doc) || (fallback.mediaChoices?.length > 1 ? '' : fallback.media || '');
    const imgUrl = getCoverUrl(doc, url, tralbum, music);
    const about = text(one(doc, '.tralbum-about'));
    return {
      source: 'bandcamp', url: String(url).split('#')[0],
      album,
      artists: artist ? [{ name: artist, creditedAs: artist, url: '' }] : [],
      barcode: '', genre: tags[0] || '', genres: [], styles: tags,
      genreCategory: resolved.category || '', firstTag: tags[0] || '',
      releaseType: kind === 'track' ? 'Single' : 'Album',
      media, mediaConfirmedUnknown: !media,
      date, label, labelIsDefault: !detectedLabel, labelConfirmedUnknown: false,
      tracks: getTracks(doc, kind, album, tralbum, music) || fallback.tracks || '', 
      // Keep album text short; do not copy extensive notes/lyrics into Douban automatically.
      description: about.slice(0, 600), imgUrl
    };
  }

  root.D2DBandcampPage = Object.freeze({ extractPage, getTags, readableDate, getCoverUrl, detectedPublisher });
})(globalThis);

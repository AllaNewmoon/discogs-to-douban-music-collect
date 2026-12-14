// D2D: helper for parsing plain visible page text or user-provided text.
// Used as a fallback when Bandcamp's semantic DOM structure is unavailable.
(function (root) {
  'use strict';
  const MAX_INPUT = 180000;
  const STOP_SECTIONS = /^(?:about|credits|tags|license|supported by|supporters|discography|contact|recommendations|more releases|related releases|community|share|wishlist|merch|merchandise|subscribe|news|music|videos|physical|digital album|digital track|tracklist|lyrics|all rights reserved|shopping cart|my collection|collection|follow|following|log in|sign up)$/i;
  const JUNK_LINE = /^(?:play|pause|buy track|buy digital album|buy now|download|add to cart|share|wishlist|more|support|gift|name your price|redeem code|from the album|view tracklist|preview|skip|next|previous|sold out|shipping|includes unlimited streaming|streaming and download|purchases come with|purchases include)$/i;

  function linesOf(text) {
    return String(text || '').slice(0, MAX_INPUT)
      .replace(/\u00a0/g, ' ').replace(/[\u200b-\u200d\ufeff]/g, '')
      .split(/\r?\n/)
      .map(s => s.replace(/[\t ]+/g, ' ').trim())
      .filter(Boolean);
  }

  function parseDate(raw) {
    let text = String(raw || '').trim();
    if (!text) return '';
    const iso = text.match(/(?:^|\b)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\b|$)/);
    if (iso) {
      const [, y, m, d] = iso;
      const dt = new Date(Date.UTC(+y, +m - 1, +d));
      if (dt.getUTCFullYear() === +y && dt.getUTCMonth() === +m - 1 && dt.getUTCDate() === +d)
        return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
    // Prefer explicitly labelled dates. Never invent month/day from a bare year.
    text = text.replace(/^(?:originally\s+)?(?:released|releases|release date|out on|published|date)\s*[:：]?\s*/i, '').trim();
    const months = {jan:1, feb:2, mar:3, apr:4, may:5, jun:6, jul:7, aug:8, sep:9, oct:10, nov:11, dec:12};
    const monthPattern = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)';
    let m = text.match(new RegExp('\\b(' + monthPattern + ')\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b', 'i'));
    let day, month, year;
    if (m) { month = months[m[1].slice(0,3).toLowerCase()]; day = +m[2]; year = +m[3]; }
    else {
      m = text.match(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(' + monthPattern + ')\\s+(\\d{4})\\b', 'i'));
      if (!m) return '';
      day = +m[1]; month = months[m[2].slice(0,3).toLowerCase()]; year = +m[3];
    }
    const dt = new Date(Date.UTC(year, month-1, day));
    if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month-1 || dt.getUTCDate() !== day) return '';
    return `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  }

  function cleanTitle(value) {
    return String(value || '').replace(/\s*\|\s*Bandcamp.*$/i, '').replace(/\s*[·-]\s*Bandcamp\s*$/i, '').trim();
  }

  function splitArtistInput(text) {
    return String(text || '').split(/\n/).map(a => a.trim()).filter(Boolean);
  }

  function metadataTitleArtists(lines) {
    let album = '', artists = [], byIndex = -1;
    // Bandcamp typically renders: Album Title / by Artist, near the top.
    const candidates = lines.slice(0, Math.min(100, lines.length));
    for (let i = 0; i < candidates.length; i++) {
      const by = candidates[i].match(/^by\s+(.{1,140})$/i);
      if (!by) continue;
      const value = by[1].trim();
      if (JUNK_LINE.test(value) || /(?:powered by|produced by|released by)/i.test(value)) continue;
      const prev = candidates[i-1] || '';
      const prev2 = candidates[i-2] || '';
      const possible = !JUNK_LINE.test(prev) && !STOP_SECTIONS.test(prev) ? prev : prev2;
      if (!possible || possible.length > 190 || /^(?:\d+\.|\$|\d{1,2}:\d{2}|\d+\s+followers)/i.test(possible)) continue;
      album = cleanTitle(possible);
      artists = [value];
      byIndex = i;
      break;
    }
    if (!album) {
      const title = candidates.find(line => /^\s*(?:album|track|title)\s*[:：]\s*\S/i.test(line));
      if (title) album = cleanTitle(title.replace(/^\s*(?:album|track|title)\s*[:：]\s*/i, ''));
    }
    if (!artists.length) {
      const match = candidates.find(line => /^(?:artist|artists|performer)\s*[:：]\s*\S/i.test(line));
      if (match) artists = [match.replace(/^(?:artist|artists|performer)\s*[:：]\s*/i, '').trim()];
    }
    return { album, artists, byIndex };
  }

  function parseTracks(lines) {
    const entries = [];
    const duration = /^\(?\d{1,2}:\d{2}(?::\d{2})?\)?$/;
    // A title can be on the same line as 1., or on the next line, with time following.
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const m = line.match(/^\s*(\d{1,3})\s*[.)]\s*(.*)$/);
      if (!m) continue;
      const num = +m[1];
      if (!num || num > 200) continue;
      let name = m[2].trim();
      let end = i;
      if (!name && i+1 < lines.length && !STOP_SECTIONS.test(lines[i+1]) && !JUNK_LINE.test(lines[i+1])) {
        name = lines[i+1]; end = i + 1;
      }
      if (!name || name.length > 170 || JUNK_LINE.test(name) || duration.test(name)) continue;
      let time = '';
      const within = name.match(/^(.*?)\s+(\d{1,2}:\d{2}(?::\d{2})?)$/);
      if (within) { name = within[1].trim(); time = within[2]; }
      else if (end + 1 < lines.length && duration.test(lines[end+1])) time = lines[end+1].replace(/[()]/g,'');
      if (!name || name.length < 2) continue;
      entries.push({ num, name, time, position: i });
    }
    // Filter out incidental numbered prose and favor a continuous tracklist starting with 1.
    const first = entries.findIndex(e => e.num === 1);
    if (first < 0) return [];
    const group = [entries[first]];
    for (let i = first + 1; i < entries.length && group.length < 120; i++) {
      const prev = group[group.length - 1], current = entries[i];
      if (current.num === prev.num + 1 && current.position - prev.position <= 12) group.push(current);
      else if (current.num > prev.num + 1 || current.position - prev.position > 12) break;
    }
    // Single track may be valid for a track-page or a one-track release.
    return group.map(e => `${e.num}. ${e.name}${e.time ? ' ' + e.time : ''}`);
  }

  function tagCandidates(lines) {
    // Only read an explicitly marked tags section or an explicit tags: line.
    for (let i = 0; i < lines.length; i++) {
      const explicit = lines[i].match(/^(?:tags|genres?|styles?)\s*[:：]\s*(.+)$/i);
      if (explicit) {
        return explicit[1].split(/[,;|]+/).map(x => x.trim()).filter(Boolean).slice(0,30);
      }
    }
    const index = lines.findIndex(x => /^(?:tags|genres|styles)$/i.test(x));
    if (index < 0) return [];
    const tags = [];
    for (let i = index + 1; i < lines.length && i < index + 24; i++) {
      const val = lines[i];
      if (STOP_SECTIONS.test(val) || /^(?:released|releases|copyright|℗|©)\b/i.test(val)) break;
      if (val.length > 45 || val.length < 2 || /\d{1,2}:\d{2}/.test(val) || JUNK_LINE.test(val)) break;
      // Pages may include "tags: jazz" followed by a comma list on next line.
      for (const p of val.split(/[,;|]+/)) {
        const v = p.trim(); if (v) tags.push(v);
      }
    }
    return Array.from(new Set(tags)).slice(0,30);
  }

  function labelCandidate(lines) {
    for (const line of lines) {
      const found = line.match(/^(?:label|record label|publisher|published by|released by)\s*[:：]\s*(.{2,100})$/i);
      if (found && !/^(?:unknown|n\/a|none|self released)$/i.test(found[1])) return found[1].trim();
    }
    return '';
  }

  function mediaCandidate(lines) {
    const chunk = lines.join(' \n ').toLowerCase();
    const media = [];
    if (/\bdigital (?:album|track|download|release)\b/.test(chunk)) media.push('Digital');
    if (/\b(?:vinyl|12["”] record|7["”] record|lp record)\b/.test(chunk)) media.push('Vinyl');
    if (/\b(?:compact disc|\bcd\b)\b/.test(chunk)) media.push('CD');
    if (/\b(?:cassette|cassette tape)\b/.test(chunk)) media.push('Cassette');
    return media.length === 1 ? { media: media[0], choices: media } : { media: '', choices: media };
  }

  function creditsCandidate(lines) {
    const index = lines.findIndex(x => /^credits$/i.test(x));
    if (index < 0) return '';
    const parts = [];
    for (let i = index+1; i < lines.length && parts.length < 24; i++) {
      const line = lines[i];
      if (STOP_SECTIONS.test(line) || /^\s*(?:released|releases)\s+/i.test(line)) break;
      parts.push(line);
    }
    return parts.join('\n').slice(0,2500);
  }

  function extractUserPastedText(text) {
    const lines = linesOf(text);
    const fields = metadataTitleArtists(lines);
    let date = '';
    for (const line of lines) {
      if (/^(?:originally\s+)?(?:released|releases|release date|out on|published|date)\b/i.test(line)) {
        date = parseDate(line); if (date) break;
      }
    }
    const tracks = parseTracks(lines);
    const tags = tagCandidates(lines);
    const label = labelCandidate(lines);
    const media = mediaCandidate(lines);
    const credits = creditsCandidate(lines);
    const detected = [fields.album && '专辑/单曲名称', fields.artists.length && '艺人', date && '发行日期',
      tracks.length && `${tracks.length} 首曲目`, tags.length && `${tags.length} 个 Tags`, label && '厂牌候选',
      media.media && '介质候选', credits && 'Credits'].filter(Boolean);
    return { album: fields.album, artists: fields.artists, date, tracks: tracks.join('\n'), tags,
      label, media: media.media, mediaChoices: media.choices, credits, detected,
      warnings: [
        ...(media.choices.length > 1 ? ['页面可能包含多个介质版本：请手动选择希望录入的版本。'] : []),
        ...(!fields.album ? ['无法确认标题，请手动填写。'] : []),
        ...(!fields.artists.length ? ['无法确认艺人，请手动填写。'] : [])
      ] };
  }
  root.D2DBandcampPaste = Object.freeze({ extractUserPastedText, parseDate, parseTracks, tagCandidates });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.D2DBandcampPaste;
})(globalThis);

// D2D 0.6.0 — pure tag mapping shared by Discogs and user-supplied Bandcamp tags.
// No DOM access, network requests or third-party dependencies.
(function (root) {
  function normalizeMusicTag(value) {
    return String(value ?? "").replace(/\s+/g, " ").trim()
      .toLowerCase()
      .replace(/[’']/g, "")
      .replace(/&/g, " and ")
      .replace(/[\/_-]+/g, " ")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  const DISCOGS_GENRE_CATEGORY = {
    "blues": "Blues",
    "childrens": "Pop",
    "classical": "Classical",
    "electronic": "Electronic",
    "folk world and country": "Folk",
    "folk": "Folk",
    "world": "World Music",
    "soundtrack": "Soundtrack",
    "funk soul": "Funk/Soul/R&B",
    "funk soul r b": "Funk/Soul/R&B",
    "hip hop": "Hip Hop",
    "rap": "Hip Hop",
    "jazz": "Jazz",
    "latin": "World Music",
    "pop": "Pop",
    "reggae": "Reggae",
    "rock": "Rock",
    "stage and screen": "Soundtrack"
  };

  const DISCOGS_STYLE_CATEGORY = {
    // Hip-Hop
    "abstract hip hop": "Hip Hop", "boom bap": "Hip Hop", "britcore": "Hip Hop",
    "conscious": "Hip Hop", "conscious hip hop": "Hip Hop", "east coast hip hop": "Hip Hop",
    "gangsta": "Hip Hop", "gangsta rap": "Hip Hop", "hardcore hip hop": "Hip Hop",
    "instrumental hip hop": "Hip Hop", "jazz rap": "Hip Hop", "miami bass": "Hip Hop",
    "old school rap": "Hip Hop", "southern rap": "Hip Hop", "west coast hip hop": "Hip Hop",
    "alternative hip hop": "Hip Hop", "jazzy hip hop": "Hip Hop", "grime": "Hip Hop",
    "trap": "Hip Hop", "drill": "Hip Hop", "rap": "Hip Hop",
    // Electronic
    "acid": "Electronic", "acid house": "Electronic", "ambient": "Electronic",
    "ambient techno": "Electronic", "electro house": "Electronic",
    "ambient house": "Electronic", "breakbeat": "Electronic", "breaks": "Electronic",
    "chiptune": "Electronic", "deep house": "Electronic", "downtempo": "Electronic",
    "drum n bass": "Electronic", "drum and bass": "Electronic", "dub techno": "Electronic",
    "dubstep": "Electronic", "electro": "Electronic", "electronica": "Electronic",
    "experimental electronic": "Electronic", "garage house": "Electronic", "hard house": "Electronic",
    "house": "Electronic", "idm": "Electronic", "big beat": "Electronic", "new beat": "Electronic",
    "illbient": "Electronic", "industrial": "Electronic", "minimal": "Electronic",
    "minimal techno": "Electronic", "progressive house": "Electronic", "psy trance": "Electronic",
    "trance": "Electronic", "tech house": "Electronic", "techno": "Electronic",
    "trip hop": "Electronic", "uk garage": "Electronic", "synthwave": "Electronic",
    "jungle": "Electronic", "breakcore": "Electronic", "hardstyle": "Electronic",
    "gabber": "Electronic", "electroclash": "Electronic", "italo disco": "Electronic",
    "eurodance": "Electronic", "euro house": "Electronic", "speed garage": "Electronic",
    "bassline": "Electronic", "minimal synth": "Electronic", "hard trance": "Electronic",
    // Rock / alternative
    "alternative": "Rock", "alternative rock": "Rock", "art rock": "Rock",
    "avant garde rock": "Rock", "garage rock": "Rock", "glam": "Rock", "goth rock": "Rock",
    "grunge": "Rock", "hard rock": "Rock", "indie rock": "Rock", "krautrock": "Rock",
    "noise rock": "Rock", "post punk": "Rock", "post rock": "Rock", "prog rock": "Rock",
    "progressive rock": "Rock", "psychedelic rock": "Rock", "punk": "Rock",
    "hardcore punk": "Rock", "post hardcore": "Rock", "new wave": "Rock", "britpop": "Rock",
    "emo": "Rock", "math rock": "Rock", "power pop": "Rock", "heavy metal": "Rock",
    "black metal": "Rock", "death metal": "Rock", "doom metal": "Rock", "thrash": "Rock",
    "speed metal": "Rock", "metalcore": "Rock", "aor": "Rock", "arena rock": "Rock",
    "rock and roll": "Rock", "shoegaze": "Rock", "stoner rock": "Rock",
    "surf": "Rock", "surf rock": "Rock", "garage": "Rock",
    // Jazz
    "avant garde jazz": "Jazz", "bebop": "Jazz", "big band": "Jazz", "bop": "Jazz",
    "cool jazz": "Jazz", "free jazz": "Jazz", "fusion": "Jazz", "hard bop": "Jazz",
    "acid jazz": "Jazz", "nu jazz": "Jazz", "jazz rock": "Jazz", "dixieland": "Jazz",
    "jazz funk": "Jazz", "latin jazz": "Jazz", "modal": "Jazz", "smooth jazz": "Jazz",
    "soul jazz": "Jazz", "spiritual jazz": "Jazz", "swing": "Jazz",
    // Funk / Soul / R&B
    "contemporary r b": "Funk/Soul/R&B", "disco": "Funk/Soul/R&B", "funk": "Funk/Soul/R&B",
    "boogie": "Funk/Soul/R&B", "quiet storm": "Funk/Soul/R&B",
    "gospel": "Funk/Soul/R&B", "neo soul": "Funk/Soul/R&B", "new jack swing": "Funk/Soul/R&B",
    "rhythm and blues": "Funk/Soul/R&B", "r b": "Funk/Soul/R&B", "soul": "Funk/Soul/R&B",
    "southern soul": "Funk/Soul/R&B", "urban": "Funk/Soul/R&B",
    // Reggae
    "dancehall": "Reggae", "lovers rock": "Reggae", "dub": "Reggae",
    "rocksteady": "Reggae", "roots reggae": "Reggae", "ska": "Reggae",
    "reggae": "Reggae", "ragga": "Reggae",
    // Folk / Country / World
    "bluegrass": "Folk", "country": "Folk", "country rock": "Rock", "traditional": "Folk",
    "traditional folk": "Folk", "contemporary folk": "Folk",
    "folk": "Folk", "folk rock": "Rock", "singer songwriter": "Folk",
    "acoustic": "Folk", "celtic": "World Music", "afrobeat": "World Music",
    "african": "World Music", "bossa nova": "World Music", "brazilian": "World Music",
    "cumbia": "World Music", "flamenco": "World Music", "indian classical": "World Music",
    "bhangra": "World Music", "fado": "World Music", "highlife": "World Music",
    "klezmer": "World Music", "soca": "World Music", "zouk": "World Music",
    "latin": "World Music", "salsa": "World Music", "samba": "World Music",
    "world": "World Music", "world music": "World Music", "reggaeton": "World Music",
    // Classical / soundtrack / experimental / light music
    "baroque": "Classical", "chamber music": "Classical", "opera": "Classical",
    "early music": "Classical", "renaissance": "Classical",
    "orchestral": "Classical", "romantic": "Classical", "modern classical": "Classical",
    "score": "Soundtrack", "soundtrack": "Soundtrack", "musical": "Soundtrack",
    "theme": "Soundtrack", "experimental": "Experimental", "noise": "Experimental",
    "avant garde": "Experimental", "free improvisation": "Experimental",
    "drone": "Experimental", "musique concrete": "Experimental", "new age": "Easy Listening",
    "easy listening": "Easy Listening", "lounge": "Easy Listening"
  };

  function resolveDoubanGenreCategory(draft) {
    const genres = Array.isArray(draft.genres) && draft.genres.length
      ? draft.genres
      : (draft.genre ? [draft.genre] : []);
    const styles = Array.isArray(draft.styles) ? draft.styles : [];

    const broadGenres = new Set([
      "folk world and country", "folk", "world", "country"
    ]);
    for (const genre of genres) {
      const normalized = normalizeMusicTag(genre);
      const category = DISCOGS_GENRE_CATEGORY[normalized];
      if (category && !broadGenres.has(normalized)) return category;
    }

    // Folk / World / Country 是较宽泛的分类，优先用更具体的 Style 判断。
    for (const style of styles) {
      const category = DISCOGS_STYLE_CATEGORY[normalizeMusicTag(style)];
      if (category) return category;
    }

    for (const genre of genres) {
      const category = DISCOGS_GENRE_CATEGORY[normalizeMusicTag(genre)];
      if (category) return category;
    }
    return "";
  }


  // Bandcamp user-visible page tags or user-provided tags (the parser controls the source).
  // Use specific music tags ahead of generic labels; ignore non-musical merchandising/location tags.
  const BANDCAMP_ALIASES = {
    "hiphop": "Hip Hop", "hip hop": "Hip Hop", "hip hop music": "Hip Hop",
    "lofi hip hop": "Hip Hop", "lo fi hip hop": "Hip Hop", "lofi beats": "Hip Hop",
    "lo fi beats": "Hip Hop", "jazzy beats": "Hip Hop", "jazzhop": "Hip Hop",
    "jazz hop": "Hip Hop", "experimental hip hop": "Hip Hop",
    "underground hip hop": "Hip Hop", "underground rap": "Hip Hop",
    "abstract beats": "Hip Hop", "instrumental beats": "Hip Hop",
    "boombap": "Hip Hop", "boom bap": "Hip Hop", "beat tape": "Hip Hop",
    "beats": "Hip Hop", "rap music": "Hip Hop", "instrumental rap": "Hip Hop",
    "synth pop": "Pop", "synthpop": "Pop", "dream pop": "Pop",
    "bedroom pop": "Pop", "indie pop": "Pop", "hyperpop": "Pop",
    "alt pop": "Pop", "alternative pop": "Pop",
    "vaporwave": "Electronic", "witch house": "Electronic", "future garage": "Electronic",
    "future bass": "Electronic", "dark ambient": "Electronic", "leftfield": "Electronic",
    "leftfield electronic": "Electronic", "lo fi house": "Electronic",
    "lofi house": "Electronic", "synthesizer": "Electronic",
    "jazz fusion": "Jazz", "modern jazz": "Jazz", "contemporary jazz": "Jazz",
    "free improv": "Experimental", "field recording": "Experimental",
    "field recordings": "Experimental", "sound art": "Experimental",
    "ambient drone": "Experimental", "experimental music": "Experimental",
    "alt r and b": "Funk/Soul/R&B", "alt r b": "Funk/Soul/R&B",
    "alternative r and b": "Funk/Soul/R&B", "r and b": "Funk/Soul/R&B",
    "rnb": "Funk/Soul/R&B", "neo soul": "Funk/Soul/R&B",
    "indie folk": "Folk", "americana": "Folk", "folk punk": "Folk",
    "post metal": "Rock", "indie": "Rock", "blackgaze": "Rock",
    "post rock": "Rock", "noise pop": "Rock", "dreampop": "Pop",
    "afrobeat": "World Music", "afrobeats": "World Music", "tropicalia": "World Music",
    "dub reggae": "Reggae", "roots dub": "Reggae",
    "cinematic soundtrack": "Soundtrack", "film score": "Soundtrack",
    "modern composition": "Classical", "neoclassical": "Classical"
  };
  const BANDCAMP_IGNORE = new Set([
    "vinyl", "cassette", "tape", "cd", "compact disc", "digital", "download", "music",
    "album", "single", "ep", "lp", "independent", "indie label", "bandcamp",
    "limited edition", "merch", "physical", "new release", "underground",
    "usa", "united states", "uk", "london", "brooklyn", "new york", "nyc",
    "los angeles", "california", "berlin", "tokyo", "japan", "paris", "france"
  ]);

  function parseBandcampTags(text) {
    const unique = new Set();
    for (const part of String(text || "").split(/[,;\n\r]+/)) {
      const tag = part.trim().replace(/^#+/, "").trim();
      if (tag) unique.add(tag);
    }
    return Array.from(unique).slice(0, 80);
  }

  function resolveBandcampTags(input) {
    const tags = Array.isArray(input) ? input : parseBandcampTags(input);
    const scores = new Map();
    const recognized = [], ignored = [], unrecognized = [];
    for (const original of tags) {
      const tag = normalizeMusicTag(original);
      if (!tag) continue;
      if (BANDCAMP_IGNORE.has(tag)) { ignored.push(original); continue; }
      let category = BANDCAMP_ALIASES[tag];
      let weight = category ? 95 : 0;
      if (!category && DISCOGS_STYLE_CATEGORY[tag]) {
        category = DISCOGS_STYLE_CATEGORY[tag];
        weight = 85;
      }
      if (!category && DISCOGS_GENRE_CATEGORY[tag]) {
        category = DISCOGS_GENRE_CATEGORY[tag];
        weight = 55;
      }
      if (!category && /\bhip hop\b/.test(tag)) {
        category = "Hip Hop";
        weight = 70;
      }
      if (!category) { unrecognized.push(original); continue; }
      if (tag === "beats" || tag === "indie") weight = 22; // Often ambiguous alone
      recognized.push({ tag: original, category });
      const prev = scores.get(category) || { score: 0, count: 0 };
      prev.score = Math.max(prev.score, weight);
      prev.count += 1;
      scores.set(category, prev);
    }
    const ranked = Array.from(scores.entries())
      .map(([category, value]) => ({ category, score: value.score + Math.min(value.count - 1, 3) * 6 }))
      .sort((a, b) => b.score - a.score || a.category.localeCompare(b.category));
    // An unqualified "beats" / "indie" tag alone is insufficient evidence.
    return { category: ranked[0]?.score >= 40 ? ranked[0].category : "", recognized, ignored, unrecognized, ranked };
  }


  // 0.6.2: strictly classify based on the FIRST displayed Bandcamp tag.
  // Do not vote on later tags or override the first tag with a broad page genre.
  function resolveBandcampFirstTag(input) {
    const tags = Array.isArray(input) ? input.filter(x => String(x || "").trim()) : parseBandcampTags(input);
    const original = String(tags[0] || "").trim();
    const normalized = normalizeMusicTag(original);
    if (!normalized || BANDCAMP_IGNORE.has(normalized)) return { tag: original, category: "", reason: "first tag is empty or non-musical" };
    let category = BANDCAMP_ALIASES[normalized] ||
      DISCOGS_STYLE_CATEGORY[normalized] || DISCOGS_GENRE_CATEGORY[normalized] || "";
    if (!category) {
      // Common compound tags with local modifiers (e.g. "underground boom-bap", "jazz rap instrumental").
      const patterns = [
        [/\b(?:hip hop|hiphop|boom bap|boombap|rap|trap music|drill|jazzhop)\b/, "Hip Hop"],
        [/\b(?:house|techno|electronic|electronica|ambient|downtempo|dnb|drum and bass|breakbeat|synthwave|jungle|vaporwave|garage house)\b/, "Electronic"],
        [/\b(?:jazz|bebop|bop|swing)\b/, "Jazz"],
        [/\b(?:soul|funk|r and b|rnb|disco)\b/, "Funk/Soul/R&B"],
        [/\b(?:rock|metal|punk|shoegaze|grunge|post hardcore)\b/, "Rock"],
        [/\b(?:indie pop|dream pop|synth pop|pop)\b/, "Pop"],
        [/\b(?:reggae|dub|ska|dancehall|rocksteady)\b/, "Reggae"],
        [/\b(?:folk|bluegrass|singer songwriter|country)\b/, "Folk"],
        [/\b(?:afrobeat|bossa nova|salsa|latin|world music|cumbia)\b/, "World Music"],
        [/\b(?:soundtrack|film score|ost)\b/, "Soundtrack"],
        [/\b(?:classical|baroque|orchestra|chamber music)\b/, "Classical"],
        [/\b(?:experimental|noise|drone|free improvisation)\b/, "Experimental"],
        [/\b(?:new age|easy listening|lounge)\b/, "Easy Listening"],
        [/\b(?:blues)\b/, "Blues"]
      ];
      category = patterns.find(([re]) => re.test(normalized))?.[1] || "";
    }
    return { tag: original, category, reason: category ? "mapped first tag" : "first tag not recognized" };
  }

  root.D2DGenres = Object.freeze({ normalizeMusicTag, resolveDoubanGenreCategory, parseBandcampTags, resolveBandcampTags, resolveBandcampFirstTag });
})(globalThis);

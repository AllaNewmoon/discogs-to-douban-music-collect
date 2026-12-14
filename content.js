(() => {
  console.log("[D2D] content script starts");

  const LOCAL_KEY = "D2D_MUSIC_LOCAL";
  const DOUBAN_NEW_SUBJECT = "https://music.douban.com/new_subject";

  /* -------------------- utils -------------------- */
  // Discogs Genre / Style -> Douban 主流派分类。
  // 优先采用明确的 Genre；当 Genre 是较宽泛的分类时，再参考 Style。
  const { normalizeMusicTag, resolveDoubanGenreCategory } = globalThis.D2DGenres;

  const GENRE_OPTION_ALIASES = {
    "Rock": ["Rock 摇滚", "摇滚 Rock", "摇滚"],
    "Jazz": ["Jazz 爵士", "爵士 Jazz", "爵士"],
    "Pop": ["Pop 流行", "流行 Pop", "流行"],
    "Hip Hop": ["Rap 说唱", "Hip-Hop 说唱", "Hip Hop 说唱", "说唱 Rap", "说唱"],
    "Electronic": ["Electronic 电子", "电子 Electronic", "电子"],
    "Reggae": ["Reggae 雷鬼", "雷鬼 Reggae", "雷鬼"],
    "Funk/Soul/R&B": ["Funk/Soul/R&B 放克/灵歌/R&B", "放克/灵歌/R&B"],
    "Classical": ["Classical 古典", "古典 Classical", "古典"],
    "Folk": ["Folk 民谣", "民谣 Folk", "民谣"],
    "World Music": ["World Music 世界音乐", "世界音乐 World", "世界音乐"],
    "Soundtrack": ["Soundtrack 原声", "原声 Soundtrack", "原声"],
    "Experimental": ["Experimental 实验", "实验 Experimental", "实验"],
    "Easy Listening": ["Easy Listening 轻音乐", "轻音乐 Easy Listening", "轻音乐"],
    // 若豆瓣当前表单没有独立 Blues 分类，则退到较接近的 Jazz。
    "Blues": ["Blues 蓝调", "蓝调 Blues", "Jazz 爵士", "爵士 Jazz", "爵士"]
  };

  function findDropdownOption(candidates) {
    const options = Array.from(document.querySelectorAll(".sub, .dropdown-menu li, [role='option']"));
    const normalizedCandidates = candidates.map(normalizeMusicTag).filter(Boolean);
    // Prefer exact option matches and visible options; never match option text
    // for a different dropdown merely because it contains an alias.
    const shown = options.filter(o => o.getClientRects().length || o.offsetParent !== null);
    const search = shown.length ? shown : options; // older Douban controls use hidden CSS menus
    for (const candidate of normalizedCandidates) {
      const exact = search.find(o => normalizeMusicTag(o.textContent) === candidate);
      if (exact) return exact;
    }
    for (const candidate of normalizedCandidates) {
      const contains = search.find(o => normalizeMusicTag(o.textContent).includes(candidate));
      if (contains) return contains;
    }
    return null;
  }

  async function selectDoubanDropdown(trigger, candidates, fieldName) {
    if (!trigger || !candidates?.some(candidate => String(candidate || '').trim())) return false;
    trigger.click();
    // Some Douban dropdowns render asynchronously after being opened.
    const option = await waitFor(() => findDropdownOption(candidates), 1600, 80);
    if (!option) {
      console.warn(`[D2D] Douban ${fieldName} option not found:`, candidates);
      return false;
    }
    option.click();
    return true;
  }

  // Select genre, album type and media. Order matters for custom Douban dropdowns.
  async function autoSelectGenreTypeMedia(draft) {
    const labels = Array.from(document.querySelectorAll('label.selected'));
    const genreCategory = draft.genreCategory || resolveDoubanGenreCategory(draft);
    const genreCandidates = GENRE_OPTION_ALIASES[genreCategory] || (genreCategory ? [genreCategory] : []);
    const typeMapping = {
      Album: ['专辑', 'Album'], Single: ['单曲', 'Single'],
      EP: ['EP'], Compilation: ['选集', 'Compilation']
    };
    const mediaMapping = {
      Vinyl: ['黑胶', 'Vinyl'], CD: ['CD'], Digital: ['数字', 'Digital'],
      Cassette: ['磁带', 'Cassette'], DVD: ['DVD'],
      'Blu-ray': ['蓝光', 'Blu-ray'], SACD: ['SACD'], File: ['数字', 'Digital']
    };
    const genreSelected = await selectDoubanDropdown(labels[0], genreCandidates, 'genre');
    await selectDoubanDropdown(labels[1], draft.releaseType ? (typeMapping[draft.releaseType] || [draft.releaseType]) : [], 'release type');
    await selectDoubanDropdown(labels[2], draft.media ? (mediaMapping[draft.media] || [draft.media]) : [], 'media');
    if (draft.source === 'bandcamp' && !genreSelected) {
      const explanation = genreCategory
        ? `首个 Bandcamp Tag「${draft.firstTag || draft.genre}」映射为 ${genreCategory}，但未能选中豆瓣流派，请手动检查`
        : `首个 Bandcamp Tag「${draft.firstTag || '未提供'}」无法匹配豆瓣流派，请手动选择`;
      warnDoubanGenre(explanation);
    }
    return genreSelected;
  }

  function prettifyDiscogsTracklist(text) {
    const lines0 = String(text || "")
      .replace(/\r/g, "")
      .split("\n")
      // 保留空行（很关键：用于“无曲号”分隔）
      .map((l) => l.replace(/[ \t]+/g, " ").trimEnd());

    const dropLine = (l) =>
      /^tracklist$/i.test(l.trim()) ||
      /^hide credits$/i.test(l.trim()) ||
      /^show credits$/i.test(l.trim()) ||
      /^credits$/i.test(l.trim());

    const isDurationOnly = (l) => /^\s*\d{1,2}:\d{2}\s*$/.test(l);

    const norm = (s) =>
      String(s || "")
        .replace(/[—-]/g, "–")
        .replace(/\s*–\s*/g, " – ")
        .replace(/[ \t]+/g, " ")
        .trim();

    // credits 关键词（用于“无曲号”情况下避免误判）
    const CREDIT_KEYS = [
      "Featuring", "Feat\\.?","Ft\\.?",
      "Written\\s*[–-]\\s*By","Written–By","Written-By",
      "Producer","Co\\s*[–-]\\s*producer","Co–producer","Co-producer",
      "Engineer","Mixed\\s*By","Mastered\\s*By",
      "Vocals?","Guitar","Horns?","Percussion","Drums?","Bass",
      "Keyboards?","Synth","Piano","Organ","Strings?","Vibraphone",
      "Drum\\s*Programming",
      "Arranged\\s*By","Orchestrated\\s*By","Conductor","Choir","Contractor",
      "Composed\\s*By","Lyrics\\s*By"
    ];
    const creditRe = new RegExp(`^(?:${CREDIT_KEYS.join("|")})\\b`, "i");

    // ===== 统一曲号识别（只要是曲号开头，就算 header）=====
    const trackTokenRe = /^([A-Z]\d{1,3}|[A-Z]|\d{1,3})\b/;
    // 无曲号曲目常见：标题 + 结尾时长
    const titleWithDurationRe = /^.+\s+\d{1,2}:\d{2}\s*$/;

    // ===== 标题识别（按你的意思改写）=====
    function isHeader(line, prevLine) {
      const s = norm(line);
      if (!s) return false;
      if (dropLine(s) || isDurationOnly(s)) return false;

      // 只要开头是曲号，无条件当 header（不管这一行里有没有 –）
      if (trackTokenRe.test(s)) return true;
      // ✅ 新规则：无曲号但“以时长结尾”的行，也当作 header（每行一首歌）
      if (titleWithDurationRe.test(s) && !creditRe.test(s)) return true;

      // 无曲号标题：必须空行后出现 + 不能是 credits + 不能是 “X – Y”
      const prevIsBlank = !String(prevLine || "").trim();
      if (!prevIsBlank) return false;
      if (creditRe.test(s)) return false;
      if (s.includes(" – ")) return false;

      return true;
    }

    // ===== [PATCH] 修复 “– 被拆成单独一行” 的情况 =====
    // 只在这种模式下合并：
    //   上一行是 header（有曲号） + 当前行只有 – + 下一行存在且不是时长/不是 dropLine
    const isDashOnlyLine = (l) => /^[\s]*[–—-][\s]*$/.test(String(l || ""));
    const merged = [];

    for (let i = 0; i < lines0.length; i++) {
      const curRaw = lines0[i];
      const cur = norm(curRaw);

      if (!cur) {
        merged.push(""); // 保留空行
        continue;
      }
      if (dropLine(cur)) continue;

      if (isDashOnlyLine(curRaw)) {
        const prev = merged.length ? merged[merged.length - 1] : "";
        const nextRaw = lines0[i + 1] || "";
        const next = norm(nextRaw);

        // ✅ 只有“上一行是曲号标题”才合并
        if (prev && trackTokenRe.test(norm(prev)) && next && !dropLine(next) && !isDurationOnly(next)) {
          merged[merged.length - 1] = `${norm(prev)} – ${next}`.trim();
          i++; // skip next
          continue;
        }

        // 否则丢掉这个孤立的 “–”
        continue;
      }

      merged.push(curRaw);
    }

    // 重新归一化一遍（把 merged 里的 raw 统一到 norm）
    const lines1 = merged.map((l) => norm(l));

    // ===== 分块 =====
    const blocks = [];
    let cur = [];

    for (let i = 0; i < lines1.length; i++) {
      const line = lines1[i];
      const prevRaw = lines1[i - 1] ?? "";

      if (!line) {
        if (cur.length) cur.push("");
        continue;
      }
      if (dropLine(line)) continue;

      if (isHeader(line, prevRaw)) {
        if (cur.length) blocks.push(cur);
        cur = [line];
        continue;
      }
      cur.push(line);
    }
    if (cur.length) blocks.push(cur);

    // ===== 块内处理：把单独的时长行拼回标题末尾；credits 行缩进；块内去重 =====
    const out = [];
    const normLineKey = (s) =>
      norm(s)
        .replace(/\bwritten\s*[–-]\s*by\b/gi, "Written–By")
        .toLowerCase();

    for (const blk0 of blocks) {
      const blk = blk0.slice();
      while (blk.length && !blk[0].trim()) blk.shift();
      while (blk.length && !blk[blk.length - 1].trim()) blk.pop();
      if (!blk.length) continue;

      let header = blk[0];
      let lastDur = "";

      for (let i = 1; i < blk.length; i++) {
        if (isDurationOnly(blk[i])) lastDur = blk[i].trim();
      }

      const body = blk.slice(1).filter((l) => !isDurationOnly(l));

      if (lastDur && !/\b\d{1,2}:\d{2}\b\s*$/.test(header)) {
        header = `${header} ${lastDur}`.trim();
      }

      const seen = new Set();
      const formatted = [header];

      for (const l of body) {
        if (!l.trim()) continue;
        const key = normLineKey(l);
        if (seen.has(key)) continue;
        seen.add(key);
        formatted.push("    " + norm(l));
      }

      if (out.length) out.push("");
      out.push(...formatted);
    }

    return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }


  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function cleanText(v) {
    return String(v ?? "").replace(/\s+/g, " ").trim();
  }

  function decodeHtmlEntities(s) {
    const str = String(s ?? "");
    // 快速处理常见情况（避免创建节点也能解决 90%）
    const quick = str
      .replace(/&#x27;/gi, "'")
      .replace(/&#39;/g, "'")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">");

    // 兜底：用 textarea 解码任意实体（包含 &#xNNNN;）
    const ta = document.createElement("textarea");
    ta.innerHTML = quick;
    return ta.value;
  }

  function sanitizeFilename(value) {
    return cleanText(value)
      .replace(/[^\x20-\x7E]/g, "") // 去掉非 ASCII（可选：保留也行，但下载更稳）
      .replace(/[\\/:*?"<>|]+/g, "")
      .replace(/\s+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 120);
  }

  function guessExtFromUrl(url) {
    try {
      const u = new URL(url);
      const m = u.pathname.match(/\.(jpg|jpeg|png|webp|gif)$/i);
      if (m) return m[1].toLowerCase();
    } catch (e) {}
    return "jpg";
  }

  // 3) 去掉链接信息（避免审核不过）
  function stripUrls(text) {
    const t = String(text ?? "");
    return t
      .replace(/https?:\/\/\S+/gi, "")
      .replace(/\bwww\.\S+/gi, "")
      .replace(/\s+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function setValue(el, value) {
  if (!el) return;
  el.focus();
  el.value = value ?? "";
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true }));
  el.dispatchEvent(new Event("blur", { bubbles: true }));
}

  async function bgSend(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (resp) => resolve(resp || { ok: false }));
    });
  }

  // 只移除 Discogs 用于区分同名艺人的尾部编号；原始署名另存 creditedAs。
  function cleanArtistName(name) {
    return cleanText(decodeHtmlEntities(name))
      .replace(/\s*\(\d+\)\s*$/, "")
      .replace(/[*✱]+/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function collectArtistCreditsFromContainer(container) {
    if (!container) return [];
    const links = Array.from(container.querySelectorAll("a[href*='/artist/']"));
    const credits = links.map((link) => {
      const creditedAs = cleanText(decodeHtmlEntities(link.textContent));
      const name = cleanArtistName(creditedAs);
      return {
        name,
        creditedAs,
        url: link.href || ""
      };
    }).filter((artist) => artist.name);

    const unique = [];
    const seen = new Set();
    for (const artist of credits) {
      const key = artist.url || artist.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(artist);
    }
    return unique;
  }

  // 旧版本草稿兼容：读取 artist0/1/2，但新版本始终使用 artists 数组。
  function getArtistCredits(draft) {
    if (Array.isArray(draft?.artists)) {
      return draft.artists.map((artist) => {
        if (typeof artist === "string") {
          const name = cleanArtistName(artist);
          return { name, creditedAs: artist, url: "" };
        }
        const creditedAs = cleanText(artist?.creditedAs || artist?.name || "");
        const name = cleanArtistName(artist?.name || creditedAs);
        return name ? { name, creditedAs: creditedAs || name, url: artist?.url || "" } : null;
      }).filter(Boolean);
    }

    return [draft?.artist0, draft?.artist1, draft?.artist2]
      .filter(Boolean)
      .map((value) => {
        const name = cleanArtistName(value);
        return { name, creditedAs: String(value), url: "" };
      });
  }

  function parseFallbackArtistCredits(text) {
    const raw = cleanText(decodeHtmlEntities(text));
    return raw.split(/\s*(?:,|;|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b)\s*/i)
      .map((creditedAs) => {
        const name = cleanArtistName(creditedAs);
        return name ? { name, creditedAs: cleanText(creditedAs), url: "" } : null;
      })
      .filter(Boolean);
  }

  function normalizeDateToYYYYMMDD(raw) {
  let t = cleanText(raw);
  if (!t) return "";

  // 先清理：去掉逗号、括号内容、st/nd/rd/th
  t = t
    .replace(/\([^)]*\)/g, " ")
    .replace(/[,]/g, " ")
    .replace(/(\d+)(st|nd|rd|th)\b/gi, "$1")
    .replace(/\s+/g, " ")
    .trim();

  // 直接命中：YYYY-MM-DD / YYYY-MM / YYYY
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  if (/^\d{4}-\d{2}$/.test(t)) return `${t}-01`;
  if (/^\d{4}$/.test(t)) return `${t}-01-01`;

  // YYYY/MM/DD 或 YYYY.MM.DD
  let m = t.match(/^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})$/);
  if (m) {
    const y = m[1];
    const mo = String(Number(m[2])).padStart(2, "0");
    const d = String(Number(m[3])).padStart(2, "0");
    return `${y}-${mo}-${d}`;
  }

  // DD/MM/YYYY 或 MM/DD/YYYY（无法可靠区分时按 MM/DD/YYYY 优先，Discogs 更常见英文月，其次是日/月）
  m = t.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = m[3];
    // 如果第一段 > 12，说明是 DD/MM/YYYY
    const month = a > 12 ? b : a;
    const day = a > 12 ? a : b;
    const mo = String(month).padStart(2, "0");
    const d = String(day).padStart(2, "0");
    return `${y}-${mo}-${d}`;
  }

  // 英文月份映射
  const monthMap = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12
  };

  const monthNum = (name) => monthMap[String(name || "").toLowerCase()] || 0;

  // 1) "12 Oct 1981"
  m = t.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (m) {
    const d = Number(m[1]);
    const mo = monthNum(m[2]);
    const y = Number(m[3]);
    if (y && mo && d) return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  // 2) "Oct 12 1981" 或 "October 12 1981"
  m = t.match(/^([A-Za-z]+)\s+(\d{1,2})\s+(\d{4})$/);
  if (m) {
    const mo = monthNum(m[1]);
    const d = Number(m[2]);
    const y = Number(m[3]);
    if (y && mo && d) return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  // 3) "Oct 1981" / "October 1981"
  m = t.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (m) {
    const mo = monthNum(m[1]);
    const y = Number(m[2]);
    if (y && mo) return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-01`;
  }

  // 兜底：抓取年份
  m = t.match(/\b(\d{4})\b/);
  if (m) return `${m[1]}-01-01`;

  return "";
}


  /* -------------------- page detection -------------------- */

  function isDiscogsPage() {
    return (
      location.hostname.includes("discogs.com") &&
      (location.pathname.startsWith("/release/") || location.pathname.startsWith("/master/"))
    );
  }

  function isDoubanNewSubject() {
    return location.hostname === "music.douban.com" && location.pathname.includes("/new_subject");
  }

  function getDoubanMusicStep() {
    // 与你贴的插件一致：basic 数量判断
    const nBasic = document.getElementsByClassName("basic").length;
    if (nBasic === 2) return 1;
    if (nBasic > 2) return 2;
    return 0;
  }

  function extractNotesLikeCopy(notesEl) {
    if (!notesEl) return "";

    // ✅ 克隆一份，避免改动页面
    const root = notesEl.cloneNode(true);

    // 1) 去掉明显不该进简介的东西（可按需增减）
    root.querySelectorAll("script, style, noscript, button").forEach((n) => n.remove());

    // 2) 把 <br> 变成换行
    root.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));

    // 3) 块级元素后面补一个换行（模拟复制的换行感）
    root.querySelectorAll("p, div, li, tr, section").forEach((el) => {
      el.appendChild(document.createTextNode("\n"));
    });

    // 4) 取文本（保留我们注入的 \n）
    let t = root.textContent || "";

    // 5) 清理：去掉开头 “Notes/Notes:” 标题
    t = t.replace(/^\s*notes?\s*:?\s*\n*/i, "");

    // 6) 统一空白，但保留换行
    t = t
      .replace(/\r/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    return t;
  }

  /* -------------------- Discogs collect -------------------- */

  /* -------------------- Discogs record label -------------------- */
  // Discogs 的“Label”与出版者对应，但它不是目录编号（Catalog Number）或发行商列表里的
  // “Distributed By / Manufactured By”。宁可提示人工确认，也不能随机选一个标签。
  function isDiscogsLabelHeading(value) {
    return /^(?:(?:record\s+)?labels?|厂牌|唱片公司|唱片厂牌|レーベル|etikett|sello|label\s*\(s\)|labels?\s*\/\s*catalog(?:ue)?\s*number)$/i
      .test(cleanText(value).replace(/[：:]$/, "").trim());
  }

  function getDiscogsLabelLink(container) {
    if (!container?.querySelector) return null;
    // 只接受真正指向 Discogs Label 的链接，不把发行公司、推荐版本误当成厂牌。
    return container.querySelector('a[href^="/label/"], a[href*="discogs.com/label/"]');
  }

  function readDiscogsLabel(valueElement, rawValue = "") {
    const anchor = getDiscogsLabelLink(valueElement);
    if (anchor) {
      const name = cleanText(decodeHtmlEntities(anchor.textContent || anchor.getAttribute?.("title") || ""));
      if (name) return name;
    }

    // 文本兜底仅针对已经定位到 Label 的值容器，绝不直接读取任意信息块。
    const text = cleanText(decodeHtmlEntities(rawValue || valueElement?.innerText || valueElement?.textContent || ""))
      .replace(/^(?:record\s+)?labels?\s*[:：]\s*/i, "")
      .replace(/^(?:厂牌|唱片公司|唱片厂牌|レーベル)\s*[:：]\s*/i, "")
      .split(/\s+[–—]\s+|\s*\n\s*/)[0]
      .trim();
    if (!text || /^(?:catalog(?:ue)?\s*(?:no\.?|number)?|cat\.?\s*no\.?|目录编号)\s*[:：]/i.test(text)) return "";
    return text;
  }

  function extractDiscogsLabel() {
    // 1) 显式 Label 节点（含新版语义属性）
    const explicitSelectors = [
      "#release-labels", '[data-testid="release-labels"]',
      '[data-testid="label-section"]', '[itemprop="recordLabel"]'
    ];
    for (const selector of explicitSelectors) {
      const section = document.querySelector(selector);
      if (!section) continue;
      const linked = getDiscogsLabelLink(section);
      if (linked) return readDiscogsLabel(section);
      const text = cleanText(section.innerText || section.textContent);
      if (text && text.length < 250) {
        const value = readDiscogsLabel(null, text);
        if (value) return value;
      }
    }

    // 发行页头部是主发行信息区，可以直接取里面的厂牌链接。
    for (const selector of ["#release-header", "#release-profile", "#profile", ".profile"]) {
      const region = document.querySelector(selector);
      const anchor = getDiscogsLabelLink(region);
      if (anchor) {
        const name = cleanText(decodeHtmlEntities(anchor.textContent));
        if (name) return name;
      }
    }

    // 2) 字段标题 + 对应值。覆盖 dt/dd、表格 th/td、普通 div/span 组合。
    const scopes = [
      "#release-header", "#release-profile", "#profile", ".profile",
      "#release", "#page_content", "main"
    ];
    for (const selector of scopes) {
      const root = document.querySelector(selector);
      if (!root) continue;
      const headings = root.querySelectorAll("dt, th, strong, b, label, span, div, .key, .label");
      for (const heading of headings) {
        // 只分析短文本节点；大容器往往含全页文本，不能视为 Label 标题。
        const headingText = cleanText(heading.textContent);
        if (headingText.length > 48 || !isDiscogsLabelHeading(headingText)) continue;
        const row = heading.closest?.("tr, dl, li, .row, .item, .profile_row") || heading.parentElement;
        const siblings = [heading.nextElementSibling, row?.querySelector?.("dd, td, .value"), row];
        for (const node of siblings) {
          if (!node) continue;
          const anchor = getDiscogsLabelLink(node);
          if (anchor) return readDiscogsLabel(node);
        }
        // 没有链接的厂牌，用同一行去掉标题后的文字作为兜底。
        for (const node of siblings) {
          if (!node) continue;
          const raw = cleanText(node.innerText || node.textContent);
          const withoutHeading = raw.replace(new RegExp(`^${headingText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[:：]?\\s*`, "i"), "");
          if (withoutHeading && withoutHeading !== raw || node !== row) {
            const v = readDiscogsLabel(null, withoutHeading);
            if (v && !isDiscogsLabelHeading(v)) return v;
          }
        }
      }
    }

    // 3) 有明确上下文的厂牌链接。限制在 release 元数据区，跳过版本列表、推荐栏。
    const main = document.querySelector("#release-header, #release-profile, #profile, main, #page_content");
    if (main?.querySelectorAll) {
      for (const anchor of main.querySelectorAll('a[href^="/label/"], a[href*="discogs.com/label/"]')) {
        if (anchor.closest?.("nav, footer, aside, [id*='version'], [class*='version'], [class*='recommend'], [id*='recommend']")) continue;
        const parentText = cleanText(anchor.parentElement?.textContent || "").slice(0, 200);
        const rowText = cleanText(anchor.closest?.("tr, li, .row, .item")?.textContent || "").slice(0, 200);
        if (/^(?:labels?|厂牌|唱片公司|唱片厂牌)\s*[:：]?\s*/i.test(parentText) ||
            /^(?:labels?|厂牌|唱片公司|唱片厂牌)\s*[:：]?\s*/i.test(rowText)) {
          const name = cleanText(decodeHtmlEntities(anchor.textContent));
          if (name) return name;
        }
      }
    }

    // 4) MusicRelease JSON-LD 结构化数据
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const root = JSON.parse(script.textContent);
        const pending = [root];
        while (pending.length) {
          const item = pending.shift();
          if (Array.isArray(item)) { pending.push(...item); continue; }
          if (!item || typeof item !== "object") continue;
          if (Array.isArray(item["@graph"])) pending.push(...item["@graph"]);
          const type = Array.isArray(item["@type"]) ? item["@type"] : [item["@type"]];
          if (!type.some((t) => /^(MusicRelease|MusicAlbum)$/i.test(String(t || "")))) continue;
          const values = item.recordLabel || item.recordingLabel;
          for (const label of (Array.isArray(values) ? values : [values])) {
            const text = typeof label === "string" ? label : label?.name;
            if (typeof text === "string" && cleanText(text)) return cleanText(text);
          }
        }
      } catch (error) { console.debug("[D2D] malformed Discogs JSON-LD", error); }
    }

    // Master 页的版本列表可能有多张不同厂牌的唱片，不能从页面任意行猜一个；
    // 交由官方 API 的 main_release 进行明确映射。
    if (/^\/master\//.test(location.pathname)) return "";

    // 5) Discogs 主信息区文本（仅在 Label 独占一行或 Label: XXX 的形式下读取）。
    const bodyText = String(document.body?.innerText || "").slice(0, 12000);
    const lines = bodyText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const inline = line.match(/^(?:record\s+)?labels?\s*[:：]\s*(.+)$/i) ||
        line.match(/^(?:厂牌|唱片公司|唱片厂牌|レーベル)\s*[:：]\s*(.+)$/i);
      if (inline) {
        const name = readDiscogsLabel(null, inline[1]);
        if (name) return name;
      }
      if (isDiscogsLabelHeading(line) && lines[i + 1]) {
        const name = readDiscogsLabel(null, lines[i + 1]);
        if (name) return name;
      }
    }
    return "";
  }

  // 抓取不到才调用背景脚本查官方发行数据，不需要用户提供 Discogs Token。
  async function resolveMissingDiscogsLabel(draft) {
    draft.label = cleanText(draft.label || "");
    if (draft.label) return { source: "page", label: draft.label };
    let response = null;
    try {
      response = await bgSend({ type: "GET_DISCOGS_LABEL", url: location.href });
    } catch (error) {
      console.warn("[D2D] Discogs API fallback failed:", error);
    }
    const label = cleanText(response?.label || "");
    if (response?.ok && label) {
      draft.label = label;
      console.log("[D2D] Discogs publisher from API:", label, response.source);
      return { source: response.source || "api", label };
    }
    console.warn("[D2D] No Discogs Label from page or API:", response?.error || "empty");

    // 页面和 API 均未识别到厂牌：直接采用用户指定的默认值，不弹窗。
    draft.label = "Self-Released";
    draft.labelIsDefault = true;
    return { source: "default", label: draft.label };
  }

  function collectDiscogsMusic() {
    const data = {
      source: "discogs",
      url: location.href,
      album: "",
      barcode: "",
      albumAltName: "",
      artists: [],
      genre: "",
      genres: [],
      styles: [],
      genreCategory: "",
      releaseType: "Album",
      media: "",
      date: "",
      label: "",
      numberOfDiscs: "1",
      isrc: "",
      tracks: "",
      description: "",
      imgUrl: ""
    };

    // album & artists：每个 Discogs artist 链接作为独立署名，绝不截断到前三位。
    try {
      const h1 = document.querySelector("h1");
      const profileTitle = document.getElementById("profile_title");

      if (profileTitle?.children?.[1]) {
        data.album = cleanText(profileTitle.children[1].textContent);
      } else if (h1) {
        const parts = cleanText(h1.textContent).split("–");
        data.album = cleanText(parts.length > 1 ? parts.slice(1).join("–") : parts[0]);
      }

      const headingCredits = collectArtistCreditsFromContainer(h1);
      const profileCredits = collectArtistCreditsFromContainer(document.querySelector(".profile"));
      const combinedCredits = [...headingCredits, ...profileCredits];
      const seenArtistCredits = new Set();
      data.artists = combinedCredits.filter((artist) => {
        const key = artist.url || artist.name.toLowerCase();
        if (seenArtistCredits.has(key)) return false;
        seenArtistCredits.add(key);
        return true;
      });

      if (!data.artists.length && h1) {
        const h1Text = cleanText(h1.textContent);
        const separator = h1Text.indexOf("–");
        const artistText = separator >= 0 ? h1Text.slice(0, separator) : "";
        data.artists = parseFallbackArtistCredits(artistText);
      }

      // Discogs 的 Various / Various Artists 有时没有独立艺人链接。
      if (!data.artists.length) {
        const h1Text = cleanText(h1?.textContent || "");
        if (/\bvarious(?:\s+artists)?\b/i.test(h1Text)) {
          data.artists = [{ name: "Various Artists", creditedAs: "Various Artists", url: "" }];
        }
      }
    } catch (e) {
      console.warn("[D2D] artist extraction failed:", e);
    }
    // profile block: 同时读取 Discogs 的 Genre 与 Style 标签。
    try {
      const pairs = [];
      const profile = document.querySelector(".profile");

      if (profile) {
        for (let i = 1; i < profile.children.length - 1; i += 2) {
          pairs.push([
            cleanText(profile.children[i].textContent),
            cleanText(profile.children[i + 1].textContent),
            profile.children[i + 1]
          ]);
        }
      } else {
        const header = document.getElementById("release-header");
        const rows = header?.children?.[2]?.children;
        if (rows) {
          for (const row of rows) {
            if (row?.children?.length >= 2) {
              pairs.push([
                cleanText(row.children[0].textContent),
                cleanText(row.children[1].textContent),
                row.children[1]
              ]);
            }
          }
        }
      }

      function extractTagValues(valueElement, rawValue, kind) {
        const linkedTags = Array.from(valueElement?.querySelectorAll("a") || [])
          .map((link) => cleanText(link.textContent))
          .filter(Boolean);
        if (linkedTags.length) return Array.from(new Set(linkedTags));

        const raw = cleanText(rawValue);
        if (!raw) return [];
        // Discogs 的 Folk, World, & Country 是一个完整 Genre 名称，不能按逗号拆开。
        if (kind === "genre" && /^folk\s*,\s*world\s*,?\s*&\s*country$/i.test(raw)) return [raw];
        return raw.split(/\s*,\s*/)
          .map(cleanText)
          .filter(Boolean);
      }

      const keyRename = {
        Genre: "genre", Genres: "genre",
        Style: "style", Styles: "style",
        Year: "date", Released: "date", Format: "media", Label: "label", Labels: "label"
      };
      const valueRename = { File: "Digital" };

      for (const [kRaw, vRaw, valueElement] of pairs) {
        const key = cleanText(kRaw).replace(/:$/, "");
        const field = keyRename[key] || "";
        if (!field) continue;

        const value = cleanText(vRaw);
        if (field === "genre") {
          data.genres = extractTagValues(valueElement, value, "genre");
          data.genre = data.genres[0] || "";
        } else if (field === "style") {
          data.styles = extractTagValues(valueElement, value, "style");
        } else if (field === "media" && !data.media) {
          const mediaValue = value.split(/[,–]\s*/)[0];
          data.media = valueRename[mediaValue] || mediaValue;
        } else if (field === "label" && !data.label) {
          data.label = readDiscogsLabel(valueElement, value);
        } else if (field === "date" && !data.date) {
          data.date = normalizeDateToYYYYMMDD(value);
        }
      }
      data.genreCategory = resolveDoubanGenreCategory(data);
      console.log("[D2D] Discogs genres/styles:", data.genres, data.styles, "=>", data.genreCategory);
    } catch (e) {
      console.warn("[D2D] Error extracting genre/style from profile:", e);
    }

    // 不依赖 profile 奇偶子节点：缺少厂牌时单独检查 label 链接、语义行、JSON-LD。
    if (!data.label) {
      data.label = extractDiscogsLabel();
      if (!data.label) console.warn("[D2D] Discogs label/publisher not found; draft will retain empty label");
    }
    console.log("[D2D] Discogs publisher/label:", data.label || "(missing)");

    // 页面文本兜底：旧版/精简版布局可能没有 .profile 成对节点。
    if (!data.genre || !data.styles.length) {
      try {
        const body = document.body.innerText || "";
        const genreMatch = body.match(/\bGenre\b\s*[:：]\s*([^\n]+)/i);
        const styleMatch = body.match(/\bStyles?\b\s*[:：]\s*([^\n]+)/i);
        if (!data.genre && genreMatch?.[1]) {
          data.genres = [cleanText(genreMatch[1])];
          data.genre = data.genres[0];
        }
        if (!data.styles.length && styleMatch?.[1]) {
          data.styles = styleMatch[1].split(/\s*,\s*/).map(cleanText).filter(Boolean);
        }
        data.genreCategory = resolveDoubanGenreCategory(data);
      } catch (e) {
        console.warn("[D2D] Error in genre/style fallback:", e);
      }
    }
    // [PATCH] 日期兜底：Discogs 页面结构变化时，从更通用的“key/value”块抓 Released/Year
    if (!data.date) {
      try {
        // 1) 新版 release 页面常见：#release-header 的表格行
        const header = document.getElementById("release-header");
        if (header) {
          const rows = header.querySelectorAll("tr, .content tr, .profile tr, .table tr");
          for (const row of rows) {
            const cells = row.querySelectorAll("th, td");
            if (cells.length >= 2) {
              const k = cleanText(cells[0].textContent).replace(":", "");
              const v = cleanText(cells[1].textContent);
              if (!v) continue;
              if (/^Released$/i.test(k) || /^Release Date$/i.test(k)) {
                data.date = normalizeDateToYYYYMMDD(v);
                break;
              }
              if (/^Year$/i.test(k)) {
                data.date = normalizeDateToYYYYMMDD(v);
                // 不 break，让 Released 有机会覆盖更精确日期
              }
            }
          }
        }

        // 2) 侧边栏/资料块：常见 dt/dd 或 label/value
        if (!data.date) {
          const candidates = Array.from(document.querySelectorAll("dt, th, strong, span"));
          for (const node of candidates) {
            const label = cleanText(node.textContent).replace(":", "");
            if (!/^(Released|Release Date|Year)$/i.test(label)) continue;

            // dt/dd 结构
            const dd = node.nextElementSibling;
            if (dd) {
              const v = cleanText(dd.textContent);
              if (v) {
                data.date = normalizeDateToYYYYMMDD(v);
                if (data.date) break;
              }
            }

            // 同行结构
            const parent = node.parentElement;
            if (parent) {
              const v = cleanText(parent.textContent.replace(node.textContent, ""));
              if (v) {
                data.date = normalizeDateToYYYYMMDD(v);
                if (data.date) break;
              }
            }
          }
        }

        // 3) 最后兜底：从页面文本抓
        if (!data.date) {
          const body = document.body.innerText || "";
          const m =
            body.match(/\bReleased\b\s*[:：]\s*([^\n]+)/i) ||
            body.match(/\bRelease Date\b\s*[:：]\s*([^\n]+)/i) ||
            body.match(/\bYear\b\s*[:：]\s*(\d{4})/i);
          if (m && m[1]) data.date = normalizeDateToYYYYMMDD(m[1]);
        }
      } catch (e) {}
    }

    // tracks
  // tracks (MOST STABLE: just copy Discogs pre-formatted text)
  try {
    // Discogs 可能有多个 tracklist 容器，优先级从新到旧
    const trackRoot =
      document.querySelector("#tracklist") ||
      document.querySelector("#release-tracklist") ||
      document.querySelector("[data-tracklist]") ||
      document.querySelector('section[id*="track"]') ||
      null;

    if (!trackRoot) {
      console.warn("[D2D] tracklist root not found");
      data.tracks = "";
    } else {
      // 直接用 innerText 保留换行
      let t = trackRoot.innerText || "";

      // 轻微清理：去掉多余空行、行首尾空格
      t = t
        .replace(/\r/g, "")
        .split("\n")
        .map((x) => x.replace(/[ \t]+/g, " ").trimEnd())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      data.tracks = prettifyDiscogsTracklist(t);

      console.log("[D2D] tracks captured lines =", data.tracks.split("\n").length);
    }
  } catch (e) {
    console.warn("[D2D] tracks collect failed:", e);
    data.tracks = "";
  }

      // barcode：兜底从页面全文找 8-14 位
      try {
        const text = document.body.innerText || "";
        const m = text.match(/\b(?:Barcode|EAN|UPC)\b[^\d]{0,20}(\d{8,14})/i);
        if (m) data.barcode = m[1];
      } catch (e) {}

      // cover image
      try {
        const gallery = document.querySelector(".image_gallery");
        const dataImages = gallery?.getAttribute("data-images");
        if (dataImages) {
          const images = JSON.parse(dataImages);
          data.imgUrl = images?.[0]?.full || "";
        }
        if (!data.imgUrl) {
          data.imgUrl = document.querySelector('[property="og:image"]')?.content || "";
        }
      } catch (e) {}

    // description：不包含链接信息（也不放 Discogs url）
    try {
      const notesEl = document.getElementById("notes") || document.getElementById("release-notes");
      let notesText = extractNotesLikeCopy(notesEl);

      // 去链接（你原来的）
      notesText = stripUrls(notesText);

      // 去重（非常建议保留：Discogs 有时确实会重复渲染两份）
      if (notesText) {
        const s = notesText.trim();
        const mid = Math.floor(s.length / 2);
        if (s.slice(0, mid).trim() === s.slice(mid).trim()) {
          notesText = s.slice(0, mid).trim();
        }
      }

      const suffix = "如有信息错误请更正。";
      data.description = (notesText ? `${notesText}\n\n========\n\n${suffix}` : suffix).trim();
    } catch (e) {
      data.description = "如有信息错误请更正。";
    }

    // 未能识别的字段保持为空，避免把未知介质/厂牌伪装成 Vinyl / Self-Released。

    return data;
  }

  async function maybeDownloadCover(draft) {
    if (!draft?.imgUrl) return;

    // 防重复：同一个 imgUrl 只下 1 次
    const firstArtist = getArtistCredits(draft)[0]?.name || "";
    const key = `${draft.imgUrl}|${draft.album}|${firstArtist}`;
    const stored = await chrome.storage.local.get(["d2d_downloaded_cover_key"]);
    if (stored?.d2d_downloaded_cover_key === key) return;

    const artist = getArtistCredits(draft)[0]?.name || "";
    const base = sanitizeFilename([draft.album, artist].filter(Boolean).join("-")) || "douban_cover";
    const ext = guessExtFromUrl(draft.imgUrl);
    const filename = `${base}.${ext}`;

    const resp = await bgSend({ type: "DOWNLOAD_COVER", url: draft.imgUrl, filename });
    if (resp?.ok) {
      await chrome.storage.local.set({ d2d_downloaded_cover_key: key });
      console.log("[D2D] cover downloaded:", filename);
    } else {
      console.warn("[D2D] cover download failed:", resp?.error || "unknown");
    }
  }

  function injectCollectButton() {
    if (document.getElementById("d2d-collect-btn")) return;

    const btn = document.createElement("button");
    btn.id = "d2d-collect-btn";
    btn.textContent = "Collect";
    btn.style.cssText = `
      position: fixed;
      top: 16px;
      left: 16px;
      z-index: 999999;
      padding: 8px 12px;
      border: 0;
      border-radius: 6px;
      background: #1f1f1f;
      color: #fff;
      font-size: 14px;
      cursor: pointer;
      box-shadow: 0 6px 20px rgba(0,0,0,.2);
    `;



    btn.addEventListener("click", async () => {
      try {
        const draft = collectDiscogsMusic();
        await resolveMissingDiscogsLabel(draft);
        console.log("[D2D] draft.date =", draft.date, "raw url:", draft.url);
        console.log("[D2D] collected:", draft);
        console.log("[D2D] Genre extracted from profile:", draft.genre);

        // 自动下载封面（在打开豆瓣前就触发）
        await maybeDownloadCover(draft);

        console.log("[D2D] preserved artist credits:", getArtistCredits(draft));

        const resp = await bgSend({ type: "SAVE_DRAFT", draft });
        if (!resp?.ok || !resp.draftId) {
          console.error("[D2D] SAVE_DRAFT failed:", resp?.error);
          window.alert("D2D 草稿保存失败，请重试：" + (resp?.error || "未知错误"));
          return;
        }
        window.open(`${DOUBAN_NEW_SUBJECT}#d2d=${resp.draftId}`, "_blank");
      } catch (e) {
        console.error("[D2D] collect failed:", e);
      }
    });

    document.body.appendChild(btn);
  }

  /* -------------------- Douban autofill -------------------- */

  async function waitFor(conditionFn, timeoutMs = 15000, intervalMs = 250) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const v = conditionFn();
      if (v) return v;
      await sleep(intervalMs);
    }
    return null;
  }

  function fillDoubanStep1(draft) {
    const titleInput = document.getElementById("p_title");
    const barcodeInput = document.getElementById("uid");

    if (titleInput) setValue(titleInput, draft.album || "");
    if (barcodeInput && draft.barcode) setValue(barcodeInput, draft.barcode);

    // 使用 tab-scoped sessionStorage 跨两步，不与其他豆瓣标签页互相覆盖。
    if (draft.draftId) sessionStorage.setItem(LOCAL_KEY, JSON.stringify(draft));
    else localStorage.setItem(LOCAL_KEY, JSON.stringify(draft)); // 0.5.2 旧草稿兼容

    // 推进流程
    let btn = null;
    if (draft.barcode) {
      btn = document.getElementsByClassName("submit")?.[0] || null;
    } else {
      btn = document.getElementsByClassName("btn-link")?.[0] || null;
    }
    if (btn) btn.click();
  }

  function firstElement(...elements) {
    return elements.find((element) => element instanceof Element) || null;
  }

  function getDoubanArtistInputs(container) {
    const root = container || document;
    const candidates = Array.from(root.querySelectorAll(
      "input[name='p_48'], input.input_basic, input[type='text']"
    ));
    return Array.from(new Set(candidates)).filter((input) =>
      !input.disabled && input.type !== "hidden" && input.offsetParent !== null
    );
  }

  function findAddArtistControl(container) {
    if (!container) return null;
    const localScope = container;
    const parentScope = container.parentElement;
    const selectors = "a, button, input[type='button'], input[type='submit'], [role='button'], [class*='add']";
    const localCandidates = Array.from(localScope.querySelectorAll(selectors));
    const parentCandidates = parentScope
      ? Array.from(parentScope.querySelectorAll(selectors))
      : [];
    const candidates = Array.from(new Set([...localCandidates, ...parentCandidates]));
    return candidates.find((element) => {
      const text = [
        element.textContent,
        element.getAttribute("aria-label"),
        element.getAttribute("title"),
        element.getAttribute("value"),
        typeof element.className === "string" ? element.className : ""
      ].join(" ").toLowerCase();
      return /(添加|增加|新增|再加|add\s*(artist|performer)?|\+)/i.test(text) &&
        !/(删除|移除|remove|delete)/i.test(text);
    }) || null;
  }

  async function fillDoubanArtistList(draft) {
    const artists = getArtistCredits(draft);
    if (!artists.length) return true;

    const musicianBlock = document.querySelector(".item.list.musicians") ||
      document.querySelector("[class~='musicians']") ||
      document.querySelector("input[name='p_48']")?.parentElement || null;
    if (!musicianBlock) {
      console.warn("[D2D] Douban musician field not found; retained artist data:", artists);
      return false;
    }

    let inputs = getDoubanArtistInputs(musicianBlock);
    let attempts = 0;
    // 豆瓣表单通常通过“添加表演者”动态增加输入行；每次点击都确认输入数量确实增加。
    while (inputs.length < artists.length && attempts < artists.length + 2) {
      const addControl = findAddArtistControl(musicianBlock);
      if (!addControl) break;
      const previousCount = inputs.length;
      addControl.click();
      const updated = await waitFor(() => {
        const nextInputs = getDoubanArtistInputs(musicianBlock);
        return nextInputs.length > previousCount ? nextInputs : null;
      }, 1800, 100);
      attempts += 1;
      if (!updated) break;
      inputs = updated;
    }

    const count = Math.min(inputs.length, artists.length);
    for (let i = 0; i < count; i += 1) {
      // name 是清理过 Discogs 消歧编号的署名；creditedAs 原样保存在草稿供核对。
      setValue(inputs[i], artists[i].name || artists[i].creditedAs || "");
    }

    if (inputs.length < artists.length) {
      console.warn(
        `[D2D] Douban only exposed ${inputs.length} performer fields for ${artists.length} credited artists. ` +
        "Unfilled credits remain in the draft data; the page may not expose an add-performer control."
      );
      return false;
    }
    return true;
  }

  /* -------------------- Douban publisher field -------------------- */
  function isPublisherFieldHeading(text) {
    const value = cleanText(text).replace(/[:：*＊]/g, "").trim();
    return /^(?:出版者|发行者|发行公司|唱片公司|出版公司|厂牌|出版发行|record\s*label|publisher|label)$/i.test(value);
  }

  function findDoubanPublisherField() {
    const writable = (element) => element &&
      element.matches?.("input:not([type='hidden']):not([type='checkbox']), textarea") &&
      !element.disabled && !element.readOnly;

    // 优先语义标题，不依赖 item.basic 的顺序，也不直接假定 #p_50 必然正确。
    for (const heading of document.querySelectorAll("label, dt, th, .item-label, .item-title, .item .title, .item .name, .item .label, strong")) {
      if (!isPublisherFieldHeading(heading.textContent)) continue;
      if (heading.htmlFor) {
        const linked = document.getElementById(heading.htmlFor);
        if (writable(linked)) return linked;
      }
      const row = heading.closest(".item, tr, .form-group, li, dl") || heading.parentElement;
      const inputs = Array.from(row?.querySelectorAll("input, textarea") || []);
      const chosen = inputs.find(writable);
      if (chosen) return chosen;
    }

    // 无独立标题节点时，检测 `.item.basic` 的文本开头。
    for (const item of document.querySelectorAll(".item.basic")) {
      const text = cleanText(item.textContent).slice(0, 80);
      if (!/^(?:出版者|发行者|发行公司|唱片公司|出版公司|厂牌|出版发行|Publisher|Record Label|Label)\s*[:：*＊]?/i.test(text)) continue;
      const chosen = Array.from(item.querySelectorAll("input, textarea")).find(writable);
      if (chosen) return chosen;
    }

    // 兼容 0.4 / 0.5 的原始表单 ID，但只作为最后兜底。
    const legacy = document.querySelector("#p_50, input[name='p_50']");
    if (writable(legacy)) return legacy;
    return null;
  }

  function warnDoubanGenre(message) {
    console.warn('[D2D]', message);
    let notice = document.getElementById('d2d-genre-warning');
    if (!notice) {
      notice = document.createElement('div');
      notice.id = 'd2d-genre-warning';
      notice.style.cssText = 'position:fixed;right:16px;top:110px;z-index:2147483647;max-width:340px;background:#fff7e6;color:#663c00;border:1px solid #f6d28c;border-radius:8px;padding:12px 14px;font:13px/1.6 system-ui,sans-serif;box-shadow:0 4px 14px #0002;';
      document.body.appendChild(notice);
    }
    notice.textContent = `D2D：${message}（草稿已保留）`;
  }

  function warnDoubanPublisher(message) {
    console.warn("[D2D]", message);
    let notice = document.getElementById("d2d-publisher-warning");
    if (!notice) {
      notice = document.createElement("div");
      notice.id = "d2d-publisher-warning";
      notice.style.cssText = "position:fixed;right:16px;top:16px;z-index:2147483647;max-width:340px;background:#fff7e6;color:#663c00;border:1px solid #f6d28c;border-radius:8px;padding:12px 14px;font:13px/1.6 system-ui,sans-serif;box-shadow:0 4px 14px #0002;";
      document.body.appendChild(notice);
    }
    notice.textContent = `D2D：${message}（草稿已保留）`;
  }

  async function fillDoubanPublisher(draft) {
    // 对旧草稿也统一兜底：Discogs 和 Bandcamp 厂牌缺失时直接填默认值。
    const publisher = cleanText(draft.label || "") || "Self-Released";

    const field = await waitFor(findDoubanPublisherField, 3500, 150);
    if (!field) {
      warnDoubanPublisher(`未找到豆瓣“出版者”输入框，应填写：${publisher}`);
      return false;
    }

    // 原先 setValue() 直接 blur，遇到异步组件有机会被清空。
    // 采用原生 setter + input/change 事件，并在页面异步更新后复查一次。
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        field.focus();
        const setter = Object.getOwnPropertyDescriptor(
          field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
          "value"
        )?.set;
        if (setter) setter.call(field, publisher);
        else field.value = publisher;
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.dispatchEvent(new Event("change", { bubbles: true }));
        field.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true }));
        await sleep(450);
        if (cleanText(field.value) === publisher) {
          console.log("[D2D] publisher filled:", publisher);
          return true;
        }
      } catch (error) {
        console.warn("[D2D] publisher input attempt failed:", error);
      }
    }
    warnDoubanPublisher(`“出版者”写入后未能保留，请手动填写：${publisher}`);
    return false;
  }

  function warnBandcampCover(draft) {
    if (draft.source !== "bandcamp" || !draft.coverDownloadError) return;
    console.warn("[D2D] Bandcamp cover download:", draft.coverDownloadError);
    if (document.getElementById("d2d-cover-warning")) return;
    const notice = document.createElement("div");
    notice.id = "d2d-cover-warning";
    notice.style.cssText = "position:fixed;right:16px;top:205px;z-index:2147483646;max-width:340px;background:#fff7e6;color:#663c00;border:1px solid #f6d28c;border-radius:8px;padding:12px 14px;font:13px/1.6 system-ui,sans-serif;box-shadow:0 4px 14px #0002;";
    notice.textContent = "D2D：封面未能自动下载（" + String(draft.coverDownloadError).slice(0, 150) + "），请检查浏览器下载记录或手动保存封面。";
    document.body.appendChild(notice);
  }

  async function fillDoubanStep2(draft) {
    const albumTitle = draft.album || "";
    const releaseDate = draft.date || "";
    const barcode = draft.barcode || "";

    if (draft.description) draft.description = stripUrls(draft.description);

    const basicItems = Array.from(document.querySelectorAll(".item.basic"));
    const titleField = firstElement(
      document.querySelector("#p_27, input[name='p_27']"),
      basicItems[0]?.querySelector(".input_basic.modified, .input_basic, input")
    );
    const dateField = firstElement(
      document.querySelector("#p_51, input[name='p_51']"),
      basicItems[1]?.querySelector(".datepicker, input"),
      document.querySelector("input.hasDatepicker, input.datepicker, input[id^='date_p_']")
    );
    const barcodeField = document.querySelector("#p_53, input[name='p_53'], input[name*='barcode']");

    const fields = [
      ["album", titleField, albumTitle],
      ["release date", dateField, releaseDate],
      ["barcode", barcodeField, barcode]
    ];
    for (const [name, element, value] of fields) {
      if (!element || !value) continue;
      try {
        setValue(element, value);
      } catch (error) {
        console.warn(`[D2D] failed to fill ${name}:`, error);
      }
    }

    const artistsComplete = await fillDoubanArtistList(draft);

    const textSections = Array.from(document.querySelectorAll(".item.text.section"));
    const tracksField = textSections[0]?.querySelector(".textarea_basic, textarea");
    const descriptionField = textSections[1]?.querySelector(".textarea_basic, textarea");
    if (tracksField && draft.tracks) setValue(tracksField, draft.tracks);
    if (descriptionField && draft.description) setValue(descriptionField, draft.description);

    const genreComplete = await autoSelectGenreTypeMedia(draft);

    const referenceField = document.querySelector("textarea[name='p_152_other']");
    if (referenceField && draft.url) setValue(referenceField, draft.url);

    // 最后才填写出版者，避免其他字段引发 focus/blur 后清除自动完成组件内容。
    const publisherComplete = await fillDoubanPublisher(draft);
    return { artistsComplete, publisherComplete, genreComplete };
  }

  function getActiveDraftId() {
    const hash = location.hash.match(/(?:^#|[&])d2d=([a-zA-Z0-9_-]{8,80})(?:&|$)/);
    if (hash) {
      sessionStorage.setItem("D2D_ACTIVE_DRAFT_ID", hash[1]);
      return hash[1];
    }
    const saved = sessionStorage.getItem("D2D_ACTIVE_DRAFT_ID") || "";
    return /^[a-zA-Z0-9_-]{8,80}$/.test(saved) ? saved : "";
  }

  async function runDoubanAutoFill() {
    const draftId = getActiveDraftId();
    let draft = null;
    if (draftId) {
      // Per-tab state first: remains available across the two-step Douban navigation.
      try {
        const local = sessionStorage.getItem(LOCAL_KEY);
        if (local) {
          const stored = JSON.parse(local);
          if (stored?.draftId === draftId) draft = stored;
        }
      } catch (error) { console.warn("[D2D] invalid tab draft", error); }
      if (!draft) {
        const resp = await bgSend({ type: "GET_DRAFT", draftId });
        if (resp?.ok && resp.draft?.draftId === draftId) draft = resp.draft;
      }
      // Never fall back to another tab's global draft for id-based sessions.
    } else {
      // Support unfinished 0.5.2 sessions that used the old global draft.
      const resp = await bgSend({ type: "GET_DRAFT" });
      if (resp?.ok && resp.draft) draft = resp.draft;
      if (!draft) {
        try {
          const old = localStorage.getItem(LOCAL_KEY);
          if (old) draft = JSON.parse(old);
        } catch (_) {}
      }
    }

    if (!draft) {
      console.log("[D2D] no draft found for this Douban tab", draftId || "legacy");
      return;
    }

    await waitFor(() => document.body);

    const step = await waitFor(() => {
      const s = getDoubanMusicStep();
      return s || null;
    });

    if (!step) {
      console.warn("[D2D] cannot detect douban step");
      return;
    }

    console.log("[D2D] douban step =", step);

    if (step === 1) {
      const ok = await waitFor(
        () =>
          document.getElementById("p_title") &&
          (document.getElementsByClassName("btn-link")?.[0] || document.getElementsByClassName("submit")?.[0]),
        15000,
        250
      );
      if (!ok) {
        console.warn("[D2D] step1 elements not found (#p_title / .btn-link)");
        return;
      }
      fillDoubanStep1(draft);
      return;
    }

    if (step === 2) {
      warnBandcampCover(draft);
      // The draft was resolved for this tab above. Do not read shared localStorage
      // again, which could have been overwritten by a second music-entry session.
      const fillResult = await fillDoubanStep2(draft);
      if (fillResult?.artistsComplete === false || fillResult?.publisherComplete === false ||
          (draft.source === 'bandcamp' && fillResult?.genreComplete === false)) {
        console.warn("[D2D] incomplete artist, publisher or Bandcamp genre fields; draft retained for manual completion/retry");
        return;
      }

      // 所有艺人字段均已写入后再清理草稿。
      if (draftId) {
        sessionStorage.removeItem(LOCAL_KEY);
        // Keep the tab marker after completion: a reload must NOT accidentally
        // fall back to another legacy/global draft that belongs to another session.
        await bgSend({ type: "CLEAR_DRAFT", draftId });
      } else {
        localStorage.removeItem(LOCAL_KEY);
        await bgSend({ type: "CLEAR_DRAFT" });
      }

      console.log("[D2D] step2 filled and cleared this tab draft");
    }
  }

  /* -------------------- main -------------------- */

  (async function main() {
    if (isDiscogsPage()) {
      injectCollectButton();
    }
    if (isDoubanNewSubject()) {
      await runDoubanAutoFill();
    }
  })();

  console.log("[D2D] content script ends");
})();

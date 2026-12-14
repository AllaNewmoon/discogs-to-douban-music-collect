// D2D 0.7.0 — one-click Bandcamp-to-Douban flow + cover download.
(() => {
  'use strict';
  if (!/(?:^|\.)bandcamp\.com$/i.test(location.hostname)) return;
  const kindMatch = location.pathname.match(/^\/(album|track)\/[^/]+\/?$/i);
  if (!kindMatch) return;
  const kind = kindMatch[1].toLowerCase();

  function message(text, failed = false) {
    let banner = document.getElementById('d2d-bc-status');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'd2d-bc-status';
      banner.style.cssText = 'position:fixed;top:58px;left:16px;z-index:2147483646;max-width:min(360px,85vw);padding:10px 12px;border-radius:8px;background:#202124;color:white;font:13px/1.5 system-ui;box-shadow:0 3px 15px #0006';
      document.body.appendChild(banner);
    }
    banner.style.background = failed ? '#8b2525' : '#202124';
    banner.textContent = text;
    return banner;
  }

  function sendBackground(payload) {
    return new Promise(resolve => chrome.runtime.sendMessage(payload, response => {
      if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
      else resolve(response || { ok: false, error: '后台没有响应' });
    }));
  }

  function getDraft() {
    return globalThis.D2DBandcampPage.extractPage(document, location.href, kind);
  }

  function coverFilename(draft) {
    const artist = draft.artists?.[0]?.name || '';
    const base = [draft.album, artist].filter(Boolean).join(' - ')
      .replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '_')
      .replace(/[. ]+$/g, '').trim().slice(0, 120) || 'bandcamp_cover';
    const safeBase = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(base) ? '_' + base : base;
    let ext = 'jpg';
    try {
      const suffix = new URL(draft.imgUrl).pathname.match(/\.(jpg|jpeg|png|webp)$/i)?.[1];
      if (suffix) ext = suffix.toLowerCase();
    } catch (_) { /* default to jpg */ }
    return `${safeBase}.${ext}`;
  }

  async function downloadCover(draft) {
    if (!draft.imgUrl) {
      draft.coverDownloadError = '当前页面未找到封面图片 URL';
      console.warn('[D2D] Bandcamp cover not found');
      return;
    }
    const filename = coverFilename(draft);
    try {
      const response = await sendBackground({ type: 'DOWNLOAD_COVER', url: draft.imgUrl, filename });
      if (!response?.ok) throw new Error(response?.error || '浏览器未启动下载');
      // Chrome's downloads.download() confirms download creation, not final completion.
      draft.coverDownloadRequested = true;
      draft.coverDownloadFilename = filename;
      console.log('[D2D] Bandcamp cover download started:', filename, response.downloadId);
    } catch (error) {
      draft.coverDownloadError = String(error?.message || error);
      console.warn('[D2D] Bandcamp cover download failed:', draft.coverDownloadError);
    }
  }

  async function collect(button) {
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = 'Collecting…';
    try {
      const draft = getDraft();
      if (!draft.album || !draft.artists.length) {
        message('无法识别专辑名或艺人：请刷新 Bandcamp 页面重试。为防止错误录入，未跳转豆瓣。', true);
        return;
      }
      // The download is explicitly initiated by Collect. A cover failure must
      // never prevent a valid music draft from reaching Douban.
      message(`已识别：${draft.album}；准备下载封面和保存草稿…`);
      await downloadCover(draft);
      const result = await sendBackground({ type: 'SAVE_DRAFT', draft });
      if (!result?.ok || !result.draftId) throw new Error(result?.error || '草稿保存失败');
      // Navigate the current tab, preserving the isolated draft ID across Douban's two steps.
      location.assign(`https://music.douban.com/new_subject#d2d=${result.draftId}`);
    } catch (error) {
      console.error('[D2D] Bandcamp one-click collect error:', error);
      message('Collect 失败：' + (error?.message || String(error)), true);
    } finally {
      button.disabled = false;
      button.textContent = 'Collect';
    }
  }

  function injectButtons() {
    if (!document.body || document.getElementById('d2d-bc-collect-btn')) return;
    const css = document.createElement('style');
    css.textContent = '.d2d-bc-fixed{position:fixed!important;top:16px!important;z-index:2147483600!important;padding:9px 15px!important;border:0!important;border-radius:7px!important;background:#202124!important;color:white!important;font:600 13px/1.3 system-ui,sans-serif!important;cursor:pointer!important;box-shadow:0 4px 15px #0004!important}.d2d-bc-fixed:hover{background:#424448!important}.d2d-bc-fixed:disabled{opacity:.65!important;cursor:wait!important}#d2d-bc-collect-btn{left:16px!important}#d2d-bc-search-btn{right:16px!important}';
    (document.head || document.documentElement).appendChild(css);
    const collectBtn = document.createElement('button');
    collectBtn.type = 'button'; collectBtn.id = 'd2d-bc-collect-btn';
    collectBtn.className = 'd2d-bc-fixed'; collectBtn.textContent = 'Collect';
    collectBtn.title = '读取当前页面的唱片元数据并在本标签页跳转豆瓣';
    collectBtn.addEventListener('click', () => collect(collectBtn));
    const searchBtn = document.createElement('button');
    searchBtn.type = 'button'; searchBtn.id = 'd2d-bc-search-btn';
    searchBtn.className = 'd2d-bc-fixed'; searchBtn.textContent = 'Search';
    searchBtn.title = '一键在豆瓣搜索这张唱片';
    searchBtn.addEventListener('click', () => {
      const draft = getDraft();
      if (!draft.album) { message('当前页面未识别到标题，无法搜索。', true); return; }
      const q = `${draft.artists.map(a => a.name).join(' ')} ${draft.album}`.trim();
      location.assign('https://music.douban.com/subject_search?cat=1003&search_text=' + encodeURIComponent(q));
    });
    document.body.append(collectBtn, searchBtn);
  }
  injectButtons();
})();

const DISCOGS_API = "https://api.discogs.com";

function parseDiscogsResource(url) {
  try {
    const parsed = new URL(url);
    if (!/^(?:www\.)?discogs\.com$/i.test(parsed.hostname)) return null;
    const found = parsed.pathname.match(/^\/(release|master)\/(\d+)(?:[/-]|$)/i);
    return found ? { type: found[1].toLowerCase(), id: found[2] } : null;
  } catch (_) {
    return null;
  }
}

async function getDiscogsJSON(path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetch(`${DISCOGS_API}${path}`, {
      headers: { Accept: "application/vnd.discogs.v2.discogs+json" },
      credentials: "omit",
      signal: controller.signal
    });
    if (!resp.ok) throw new Error(`Discogs API HTTP ${resp.status}`);
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

async function getDiscogsLabel(url) {
  const resource = parseDiscogsResource(url);
  if (!resource) return { ok: false, error: "Invalid Discogs release/master URL" };
  try {
    let releaseId = resource.id;
    if (resource.type === "master") {
      const master = await getDiscogsJSON(`/masters/${resource.id}`);
      releaseId = String(master.main_release || master.most_recent_release || "");
      if (!/^\d+$/.test(releaseId)) throw new Error("Master release has no usable main_release ID");
    }
    const release = await getDiscogsJSON(`/releases/${releaseId}`);
    const labels = (Array.isArray(release.labels) ? release.labels : [])
      .map((entry) => typeof entry?.name === "string" ? entry.name.trim() : "")
      .filter(Boolean);
    if (!labels.length) return { ok: false, error: "Discogs API release has no labels" };
    // 与页面展示的 Label 一致，选官方 release 数据的首个 label，不选 companies / distributors。
    return { ok: true, label: labels[0], labels, source: resource.type === "master" ? "api:master-main-release" : "api:release", releaseId };
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
}

// Keep legacy 0.5.2 data readable, but new drafts are separate per collection.
const STATE_KEY = "d2d_music_draft";
const DRAFT_PREFIX = "d2d_draft_";
const validDraftId = (value) => typeof value === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(value);

function newDraftId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // MV3 workers normally have crypto; only used on older test environments.
  return `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}


chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg?.type === "GET_DISCOGS_LABEL") {
        sendResponse(await getDiscogsLabel(msg.url));
        return;
      }

      if (msg?.type === "SAVE_DRAFT") {
        if (!msg.draft || typeof msg.draft !== "object" || !["discogs", "bandcamp"].includes(msg.draft.source)) {
          sendResponse({ ok: false, error: "Invalid source draft" });
          return;
        }
        const draftId = newDraftId();
        const draft = { ...msg.draft, draftId, createdAt: new Date().toISOString() };
        // Both sources use Self-Released when no label could be identified.
        if (!String(draft.label ?? "").trim()) {
          draft.label = "Self-Released";
          draft.labelIsDefault = true;
        }
        await chrome.storage.local.set({ [`${DRAFT_PREFIX}${draftId}`]: draft });
        sendResponse({ ok: true, draftId });
        return;
      }

      if (msg?.type === "GET_DRAFT") {
        if (msg.draftId != null && !validDraftId(msg.draftId)) {
          sendResponse({ ok: false, error: "Invalid draft ID" });
          return;
        }
        const key = msg.draftId ? `${DRAFT_PREFIX}${msg.draftId}` : STATE_KEY;
        const result = await chrome.storage.local.get([key]);
        sendResponse({ ok: true, draft: result[key] || null });
        return;
      }

      if (msg?.type === "CLEAR_DRAFT") {
        if (msg.draftId != null && !validDraftId(msg.draftId)) {
          sendResponse({ ok: false, error: "Invalid draft ID" });
          return;
        }
        await chrome.storage.local.remove(msg.draftId ? `${DRAFT_PREFIX}${msg.draftId}` : STATE_KEY);
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === "DOWNLOAD_COVER") {
        const url = msg.url;
        const filename = msg.filename || "douban_cover.jpg";
        if (!url) {
          sendResponse({ ok: false, error: "Missing url" });
          return;
        }

        const downloadId = await chrome.downloads.download({
          url,
          filename,
          saveAs: false
        });
        sendResponse({ ok: true, downloadId });
        return;
      }

      sendResponse({ ok: false, error: "Unknown message" });
    } catch (error) {
      sendResponse({ ok: false, error: String(error) });
    }
  })();

  return true;
});

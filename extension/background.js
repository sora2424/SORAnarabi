// Narabi background: opens the app tab and fetches X's static JS files
// (abs.twimg.com) on behalf of the content script, which cannot read them
// directly because of CORS.
const api = typeof browser !== 'undefined' ? browser : chrome;
const APP_URL = 'https://x.com/i/narabi';

api.action.onClicked.addListener(async () => {
  const tabs = await api.tabs.query({ url: APP_URL + '*' });
  if (tabs.length) {
    await api.tabs.update(tabs[0].id, { active: true });
    if (tabs[0].windowId != null) await api.windows.update(tabs[0].windowId, { focused: true });
  } else {
    await api.tabs.create({ url: APP_URL });
  }
});

api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'fetchStatic') {
    let url;
    try { url = new URL(msg.url); } catch (e) { sendResponse({ ok: false, error: 'bad url' }); return; }
    if (url.protocol !== 'https:' || url.hostname !== 'abs.twimg.com') {
      sendResponse({ ok: false, error: 'host not allowed' });
      return;
    }
    fetch(url.href)
      .then(async (r) => sendResponse({ ok: r.ok, status: r.status, text: r.ok ? await r.text() : '' }))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
});

// ---- update check (GitHub releases of this project) ----
const REPO = 'sora2424/SORAnarabi';
function newer(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map(Number);
  const pb = String(b).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
}
async function checkUpdate() {
  const key = 'soranarabi.update';
  const cached = (await api.storage.local.get(key))[key];
  if (cached && Date.now() - cached.at < 6 * 3600 * 1000) return cached;
  let latest = null, url = `https://github.com/${REPO}/releases/latest`;
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json' } });
    if (r.ok) { const j = await r.json(); latest = j.tag_name; if (j.html_url) url = j.html_url; }
  } catch (e) { /* offline or repo not public yet */ }
  const current = api.runtime.getManifest().version;
  const out = { at: Date.now(), current, latest, url, hasUpdate: !!latest && newer(latest, current) };
  await api.storage.local.set({ [key]: out });
  return out;
}
api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'checkUpdate') { checkUpdate().then(sendResponse, () => sendResponse(null)); return true; }
});

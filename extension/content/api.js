// Talks to X's web API using the browser's logged-in x.com session.
// Everything X-specific that changes often (query IDs, feature flags,
// transaction id keys) is discovered from x.com itself at startup and cached.
(function (N) {
  const ext = typeof browser !== 'undefined' ? browser : chrome;
  const FALLBACK_BEARER = 'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
  const CONFIG_KEY = 'narabi.xconfig.v2';
  const CONFIG_TTL = 6 * 60 * 60 * 1000;
  const MIN_GAP_MS = 800; // minimum gap between any two API calls

  let config = null;   // { bearer, ops: {name: {id, features:[], toggles:[]}}, switches: {}, savedAt }
  let txGen = null;
  let homeDoc = null;
  const postOps = new Set(['HomeTimeline', 'HomeLatestTimeline']);

  function ct0() {
    const m = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  }
  function fetchStatic(url) {
    return new Promise((resolve, reject) => {
      ext.runtime.sendMessage({ type: 'fetchStatic', url }, (res) => {
        if (!res || !res.ok) reject(new Error('取得失敗: ' + url + ' ' + (res && (res.error || res.status))));
        else resolve(res.text);
      });
    });
  }
  async function loadHomeDoc() {
    const r = await fetch('https://x.com/home', { credentials: 'include' });
    const html = await r.text();
    homeDoc = new DOMParser().parseFromString(html, 'text/html');
    return { html, doc: homeDoc };
  }

  function parseInitialState(html) {
    const start = html.indexOf('window.__INITIAL_STATE__=');
    if (start < 0) return null;
    const from = start + 'window.__INITIAL_STATE__='.length;
    const end = html.indexOf(';window.__META_DATA__', from);
    const raw = html.slice(from, end > 0 ? end : html.indexOf('</script>', from));
    try { return JSON.parse(raw.replace(/;\s*$/, '')); } catch (e) { return null; }
  }
  function switchesFrom(state) {
    const out = {};
    const fs = state && state.featureSwitch;
    if (!fs) return out;
    const merge = (cfg) => { if (cfg) for (const k in cfg) if (cfg[k] && 'value' in cfg[k]) out[k] = cfg[k].value; };
    merge(fs.defaultConfig);
    merge(fs.user && fs.user.config);
    return out;
  }
  function parseOps(js, ops) {
    const re = /queryId:"([^"]+)",operationName:"([^"]+)",operationType:"([^"]+)",metadata:\{featureSwitches:\[([^\]]*)\],fieldToggles:\[([^\]]*)\]/g;
    const list = (s) => (s.match(/"([^"]+)"/g) || []).map((x) => x.slice(1, -1));
    let m;
    while ((m = re.exec(js))) ops[m[2]] = { id: m[1], features: list(m[4]), toggles: list(m[5]) };
    // Simpler form, in case metadata layout changes.
    const re2 = /queryId:"([^"]+)",operationName:"([^"]+)"/g;
    while ((m = re2.exec(js))) if (!ops[m[2]]) ops[m[2]] = { id: m[1], features: [], toggles: [] };
  }

  // X splits its code into many lazily loaded files ("chunks"). The page HTML
  // carries a map of chunk id -> name and chunk id -> hash; join them into URLs.
  function chunkList(html) {
    const names = {}, hashes = {};
    const re = /[,{](\d+):"([^"]+)"/g;
    let m;
    while ((m = re.exec(html))) {
      if (/^[0-9a-f]{6,24}$/.test(m[2])) hashes[m[1]] = m[2];
      else if (/^[A-Za-z][\w.~\-]*$/.test(m[2]) && !/^(i18n|icons|emoji)|countries/.test(m[2])) names[m[1]] = m[2];
    }
    const out = [];
    for (const id in names) if (hashes[id]) out.push({ name: names[id], url: `https://abs.twimg.com/responsive-web/client-web/${names[id]}.${hashes[id]}a.js` });
    return out;
  }
  const HINTS = {
    HomeLatestTimeline: /UserHandler|Home/i, HomeTimeline: /UserHandler|Home/i,
    NotificationsTimeline: /Notification/i, SearchTimeline: /Search|Explore/i, ListLatestTweetsTimeline: /List/i,
    Bookmarks: /Bookmark/i, CreateBookmark: /Bookmark/i, DeleteBookmark: /Bookmark/i,
    UserTweets: /Profile|User/i, UserByScreenName: /Profile|User/i,
  };
  // Look for an operation that is not in main.js by reading X's other code
  // files: likely ones first (by name), then the rest, a few at a time,
  // stopping as soon as it is found. Every operation seen on the way is kept.
  async function findOp(name) {
    if (!config.chunks) config.chunks = [];
    if (!config.scanned) config.scanned = [];
    const hint = HINTS[name] || new RegExp(name.replace(/Timeline$/, ''), 'i');
    const todo = config.chunks.filter((c) => !config.scanned.includes(c.url) && !/^ondemand\./.test(c.name));
    todo.sort((a, b) => (hint.test(b.name) ? 1 : 0) - (hint.test(a.name) ? 1 : 0));
    for (let i = 0; i < todo.length && !config.ops[name]; i += 6) {
      await Promise.all(todo.slice(i, i + 6).map(async (c) => {
        try { parseOps(await fetchStatic(c.url), config.ops); } catch (e) { /* skip */ }
        config.scanned.push(c.url);
      }));
    }
    await ext.storage.local.set({ [CONFIG_KEY]: config });
    return config.ops[name];
  }
  const finding = {};

  async function discover() {
    const { html, doc } = await loadHomeDoc();
    const state = parseInitialState(html);
    const switches = switchesFrom(state);
    const scripts = Array.from(doc.querySelectorAll('script[src]')).map((s) => s.src)
      .filter((u) => /abs\.twimg\.com\/responsive-web\/client-web[^/]*\/main\.[^/]+\.js/.test(u));
    const ops = {};
    let bearer = FALLBACK_BEARER;
    for (const u of scripts) {
      const js = await fetchStatic(u);
      parseOps(js, ops);
      const b = js.match(/"Bearer (AAAAAAAAA[^"]+)"/) || js.match(/"(AAAAAAAAAAAAAAAAAAAAA[A-Za-z0-9%]{60,})"/);
      if (b) bearer = b[1];
    }
    if (!Object.keys(ops).length) throw new Error('XのAPI定義が見つかりませんでした（Xの仕様が変わった可能性があります）');
    config = { bearer, ops, switches, chunks: chunkList(html), scanned: [], savedAt: Date.now() };
    await ext.storage.local.set({ [CONFIG_KEY]: config });
    return config;
  }

  async function setupTransaction(html) {
    try {
      const doc = homeDoc || (await loadHomeDoc()).doc;
      const src = html || doc.documentElement.outerHTML;
      const idxM = src.match(/,(\d+):["']ondemand\.s["']/);
      if (!idxM) throw new Error('ondemand index not found');
      const hashM = src.match(new RegExp(',' + idxM[1] + ':"([0-9a-f]+)"'));
      if (!hashM) throw new Error('ondemand hash not found');
      const js = await fetchStatic(`https://abs.twimg.com/responsive-web/client-web/ondemand.s.${hashM[1]}a.js`);
      txGen = N.xclient.create(doc, js);
    } catch (e) {
      console.warn('[SORAnarabi] transaction id unavailable, continuing without it:', e);
      txGen = null;
    }
  }

  async function init(force) {
    if (!ct0()) throw Object.assign(new Error('x.com にログインしていません'), { code: 'LOGIN' });
    if (!force) {
      const saved = (await ext.storage.local.get(CONFIG_KEY))[CONFIG_KEY];
      if (saved && Date.now() - saved.savedAt < CONFIG_TTL) config = saved;
    }
    if (!config || force) await discover();
    await setupTransaction();
  }

  // ---- request queue (keeps calls spaced out to be gentle on the account) ----
  let last = 0;
  let chain = Promise.resolve();
  function queued(fn) {
    const run = chain.then(async () => {
      const wait = last + MIN_GAP_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      last = Date.now();
      return fn();
    });
    chain = run.catch(() => {});
    return run;
  }

  async function headers(method, path, json) {
    const h = {
      authorization: 'Bearer ' + config.bearer,
      'x-csrf-token': ct0(),
      'x-twitter-auth-type': 'OAuth2Session',
      'x-twitter-active-user': 'yes',
      'x-twitter-client-language': 'ja',
    };
    if (json) h['content-type'] = 'application/json';
    if (txGen) {
      try { h['x-client-transaction-id'] = await txGen.generate(method, path); } catch (e) { /* ignore */ }
    }
    return h;
  }

  function buildFeatures(op, extra) {
    const f = {};
    for (const name of op.features) f[name] = config.switches[name] === true;
    return Object.assign(f, extra || {});
  }

  const learnedFeatures = {};
  let rediscovered = false;

  async function graphql(name, variables, opts = {}) {
    if (!config) await init();
    let op = config.ops[name];
    if (!op) { finding[name] = finding[name] || findOp(name); op = await finding[name]; delete finding[name]; }
    if (!op && !rediscovered) { rediscovered = true; await discover(); op = config.ops[name] || await findOp(name); }
    if (!op) throw new Error(`この機能（${name}）は今のXでは見つかりませんでした`);
    const features = buildFeatures(op, learnedFeatures[name]);
    const fieldToggles = {};
    for (const t of op.toggles) fieldToggles[t] = false;
    const usePost = opts.post || postOps.has(name);
    const path = `/i/api/graphql/${op.id}/${name}`;
    let res;
    if (usePost) {
      const body = JSON.stringify({ variables, features, fieldToggles, queryId: op.id });
      res = await queued(async () => fetch('https://x.com' + path, { method: 'POST', credentials: 'include', headers: await headers('POST', path, true), body }));
    } else {
      const q = new URLSearchParams({ variables: JSON.stringify(variables), features: JSON.stringify(features), fieldToggles: JSON.stringify(fieldToggles) });
      res = await queued(async () => fetch('https://x.com' + path + '?' + q, { credentials: 'include', headers: await headers('GET', path) }));
    }
    if (res.status === 429) {
      const reset = res.headers.get('x-rate-limit-reset');
      throw Object.assign(new Error('読み込み回数の上限に達しました。しばらく待ってから再開します'), { code: 'RATE', reset: reset ? Number(reset) * 1000 : Date.now() + 15 * 60 * 1000 });
    }
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { /* not json */ }
    if (res.status === 400 && data && data.errors && !opts.retried) {
      // "The following features cannot be null: a, b" -> fill them in and retry once.
      const msg = data.errors.map((e) => e.message).join(' ');
      const m = msg.match(/features cannot be null:\s*(.+)$/);
      if (m) {
        learnedFeatures[name] = learnedFeatures[name] || {};
        m[1].split(',').map((s) => s.trim()).filter(Boolean).forEach((k) => { learnedFeatures[name][k] = false; });
        return graphql(name, variables, Object.assign({}, opts, { retried: true }));
      }
    }
    if ((res.status === 404 || res.status === 405) && !opts.retried) {
      if (res.status === 405 || !usePost) {
        // Maybe X switched GET/POST for this operation.
        if (usePost) postOps.delete(name); else postOps.add(name);
        return graphql(name, variables, Object.assign({}, opts, { retried: true, post: !usePost }));
      }
    }
    if (!res.ok) throw new Error(`Xからエラー (${res.status}) ${data && data.errors ? data.errors.map((e) => e.message).join(' / ') : ''}`);
    if (data && data.errors && !data.data) throw new Error(data.errors.map((e) => e.message).join(' / '));
    return data;
  }

  // ---- REST v1.1 (used for X's own multi-account switching) ----
  async function rest(method, path, form) {
    if (!config) await init();
    const full = '/i/api/1.1/' + path + '.json';
    const h = await headers(method, full, false);
    let body;
    if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    const res = await queued(async () => fetch('https://x.com' + full, { method, credentials: 'include', headers: h, body }));
    const text = await res.text();
    let data = null; try { data = JSON.parse(text); } catch (e) { /* ignore */ }
    if (!res.ok) throw new Error(`Xからエラー (${res.status}) ${data && data.errors ? data.errors.map((e) => e.message).join(' / ') : ''}`);
    return data;
  }
  function currentUserId() {
    const m = document.cookie.match(/(?:^|;\s*)twid=([^;]+)/);
    if (!m) return null;
    const v = decodeURIComponent(m[1]).replace(/^"|"$/g, '');
    const id = v.match(/u=(\d+)/);
    return id ? id[1] : null;
  }
  const accounts = {
    // Accounts the browser is logged in to on x.com (X's own account switcher list).
    list: async () => ((await rest('GET', 'account/multi/list')) || {}).users || [],
    current: currentUserId,
    // Uses X's own switch; this changes the active account for x.com in this browser.
    switchTo: async (userId) => {
      await rest('POST', 'account/multi/switch', { user_id: userId });
      for (const k in userIds) delete userIds[k];
    },
  };

  // ---- high-level calls ----
  const tl = {
    home: (cursor) => graphql('HomeLatestTimeline', { count: 20, includePromotedContent: false, latestControlAvailable: true, requestContext: 'launch', cursor }),
    forYou: (cursor) => graphql('HomeTimeline', { count: 20, includePromotedContent: false, latestControlAvailable: true, requestContext: 'launch', cursor }),
    notifications: (cursor) => graphql('NotificationsTimeline', { timeline_type: 'All', count: 20, cursor }),
    mentions: (cursor) => graphql('NotificationsTimeline', { timeline_type: 'Mentions', count: 20, cursor }),
    list: (listId, cursor) => graphql('ListLatestTweetsTimeline', { listId: String(listId), count: 20, cursor }),
    search: (q, cursor) => graphql('SearchTimeline', { rawQuery: q, count: 20, querySource: 'typed_query', product: 'Latest', cursor }),
    // "Buzz": popular posts from the last ~day, using X's own search filters.
    buzz: (param, cursor) => {
      const [min, keyword, lang] = String(param || '5000||ja').split('|');
      const since = new Date(Date.now() - 36 * 3600 * 1000).toISOString().slice(0, 10);
      const q = [keyword || '', `min_faves:${Number(min) || 5000}`, lang ? `lang:${lang}` : '', '-filter:replies', `since:${since}`].filter(Boolean).join(' ');
      return graphql('SearchTimeline', { rawQuery: q, count: 20, querySource: 'typed_query', product: 'Top', cursor });
    },
    bookmarks: (cursor) => graphql('Bookmarks', { count: 20, includePromotedContent: false, cursor }),
    user: async (screenName, cursor) => {
      const id = await userId(screenName);
      return graphql('UserTweets', { userId: id, count: 20, includePromotedContent: false, withQuickPromoteEligibilityTweetFields: false, withVoice: true, cursor });
    },
  };
  const userIds = {};
  async function userId(screenName) {
    const key = screenName.toLowerCase();
    if (userIds[key]) return userIds[key];
    const d = await graphql('UserByScreenName', { screen_name: screenName, withSafetyModeUserFields: true });
    const r = d && d.data && d.data.user && d.data.user.result;
    if (!r || !r.rest_id) throw new Error('ユーザーが見つかりません: @' + screenName);
    userIds[key] = r.rest_id;
    return r.rest_id;
  }

  const actions = {
    like: (id) => graphql('FavoriteTweet', { tweet_id: id }, { post: true }),
    unlike: (id) => graphql('UnfavoriteTweet', { tweet_id: id }, { post: true }),
    retweet: (id) => graphql('CreateRetweet', { tweet_id: id, dark_request: false }, { post: true }),
    unretweet: (id) => graphql('DeleteRetweet', { source_tweet_id: id, dark_request: false }, { post: true }),
    bookmark: (id) => graphql('CreateBookmark', { tweet_id: id }, { post: true }),
    unbookmark: (id) => graphql('DeleteBookmark', { tweet_id: id }, { post: true }),
    post: (text, replyTo) => {
      const v = { tweet_text: text, dark_request: false, media: { media_entities: [], possibly_sensitive: false }, semantic_annotation_ids: [] };
      if (replyTo) v.reply = { in_reply_to_tweet_id: replyTo, exclude_reply_user_ids: [] };
      return graphql('CreateTweet', v, { post: true });
    },
  };

  N.api = { init, tl, actions, accounts, hasLogin: () => !!ct0(), refreshConfig: () => init(true) };
})(window.NARABI);

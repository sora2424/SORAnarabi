// Narabi UI. Plain DOM, no framework. All user/X text goes in via textContent.
(function (N) {
  const ext = typeof browser !== 'undefined' ? browser : chrome;
  const STATE_KEY = 'narabi.state.v1';
  const SWATCHES = ['#6C78E6', '#3FA06A', '#D2733C', '#C9497A', '#2B9BB0', '#8B6BD9', '#C9A227', '#7A8494'];
  const TYPES = {
    home: { label: 'ホーム（最新）', mark: '#', group: 'タイムライン' },
    forYou: { label: 'おすすめ', mark: '#', group: 'タイムライン' },
    notifications: { label: '通知', mark: '#', group: 'タイムライン' },
    mentions: { label: 'メンション', mark: '#', group: 'タイムライン' },
    bookmarks: { label: 'ブックマーク', mark: '#', group: 'タイムライン' },
    list: { label: 'リスト', mark: '#', group: 'リスト', param: 'リストのURLまたはID' },
    search: { label: '検索', mark: '?', group: '検索・ユーザー', param: '検索する言葉' },
    user: { label: 'ユーザー', mark: '@', group: '検索・ユーザー', param: '@ユーザー名' },
    hashtag: { label: 'ハッシュタグ', mark: '#', group: '検索・ユーザー', param: '#ハッシュタグ' },
    buzz: { label: 'バズ（話題の投稿）', mark: '!', group: '検索・ユーザー' },
  };
  const uid = () => Math.random().toString(36).slice(2, 10);
  const defaultState = () => ({
    settings: { theme: 'dark', accent: SWATCHES[0], fontSize: 12.5, colWidth: 270, autoRefresh: true, refreshSec: 60, volume: 0.3 },
    current: 'w1',
    workspaces: [
      { id: 'w1', name: 'ふだん', columns: [
        { id: uid(), type: 'home', title: 'ホーム' },
        { id: uid(), type: 'notifications', title: '通知' },
        { id: uid(), type: 'mentions', title: 'メンション' },
        { id: uid(), type: 'bookmarks', title: 'ブックマーク' },
      ] },
    ],
  });

  let state;
  let updateInfo = null;
  let accountList = []; // [{user_id, name, screen_name, avatar_image_url}]
  const runtime = {}; // per column: { items, keys:Set, bottom, timer, pending:[], el, busy, pausedUntil }

  // ---------- helpers ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const svgNS = 'http://www.w3.org/2000/svg';
  function icon(name, size = 16) {
    const paths = {
      heart: 'M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z',
      repeat: 'M4 9V7a2 2 0 0 1 2-2h11l-3-3M20 15v2a2 2 0 0 1-2 2H7l3 3',
      reply: 'M10 5L4 11l6 6M4 11h10a6 6 0 0 1 6 6v2',
      bookmark: 'M6 3.5h12v17l-6-4.5-6 4.5z',
      plus: 'M12 5v14M5 12h14',
      gear: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 13a7.6 7.6 0 0 0 0-2l2-1.5-2-3.5-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.5 2 1.5a7.6 7.6 0 0 0 0 2l-2 1.5 2 3.5 2.4-1a7.4 7.4 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.5z',
      refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
      pen: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
      more: 'M5 12h.01M12 12h.01M19 12h.01',
      x: 'M6 6l12 12M18 6L6 18',
      left: 'M15 6l-6 6 6 6',
      right: 'M9 6l6 6-6 6',
      play: 'M8 5v14l11-7z',
    };
    const s = document.createElementNS(svgNS, 'svg');
    s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', name === 'more' ? '3.2' : '2');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(svgNS, 'path'); p.setAttribute('d', paths[name]); s.appendChild(p);
    return s;
  }
  function safeUrl(u) {
    try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null; } catch (e) { return null; }
  }
  function relTime(d) {
    const s = Math.floor((Date.now() - d.getTime()) / 1000);
    if (s < 60) return s + '秒';
    if (s < 3600) return Math.floor(s / 60) + '分';
    if (s < 86400) return Math.floor(s / 3600) + '時間';
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }
  function fmtCount(n) { return n >= 10000 ? (n / 10000).toFixed(n >= 100000 ? 0 : 1) + '万' : String(n); }
  function save() { return ext.storage.local.set({ [STATE_KEY]: state }); }
  const ws = () => state.workspaces.find((w) => w.id === state.current) || state.workspaces[0];

  function toast(msg) {
    const t = h('div', { class: 'nb-toast', role: 'status', text: msg });
    document.body.append(t);
    setTimeout(() => t.remove(), 3500);
  }

  // ---------- theme ----------
  function applySettings() {
    const s = state.settings;
    const dark = s.theme === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : s.theme === 'dark';
    const b = document.body;
    b.dataset.theme = dark ? 'dark' : 'light';
    b.style.setProperty('--accent', s.accent);
    b.style.setProperty('--fs', s.fontSize + 'px');
    b.style.setProperty('--colw', s.colWidth + 'px');
    document.querySelectorAll('video').forEach((v) => { v.volume = s.volume; });
  }

  // ---------- text rendering ----------
  function renderText(tw) {
    const frag = document.createDocumentFragment();
    let text = tw.text;
    const media = new Set(tw.media.map((m) => m.url));
    // Replace t.co links with readable links; drop the media link.
    const tokens = text.split(/(https:\/\/t\.co\/\w+|@\w{1,15}|#[^\s!-\/:-@\[-^`{-~、。！？「」（）]+)/g);
    for (const tok of tokens) {
      if (!tok) continue;
      if (tok.startsWith('https://t.co/')) {
        const u = tw.urls.find((x) => x.short === tok);
        if (!u) { if (!tw.media.length) frag.append(tok); continue; }
        const href = safeUrl(u.expanded);
        frag.append(href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer', text: u.display }) : u.display);
      } else if (tok[0] === '@' && /^@\w{1,15}$/.test(tok)) {
        frag.append(h('a', { href: 'https://x.com/' + tok.slice(1), target: '_blank', rel: 'noopener noreferrer', text: tok }));
      } else if (tok[0] === '#' && tok.length > 1) {
        const tag = tok.slice(1);
        frag.append(h('a', { href: 'https://x.com/hashtag/' + encodeURIComponent(tag), target: '_blank', rel: 'noopener noreferrer', title: 'クリックでカラムに追加（Ctrl+クリックでXで開く）', text: tok,
          onclick: (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); addHashtagColumn(tag); } }));
      } else frag.append(tok);
    }
    void media;
    return frag;
  }

  function renderMedia(list) {
    if (!list.length) return null;
    const box = h('div', { class: 'nb-media n' + Math.min(list.length, 4) });
    for (const m of list.slice(0, 4)) {
      if (m.video && m.type === 'animated_gif') {
        box.append(h('video', { src: m.video, poster: m.thumb, autoplay: true, loop: true, muted: true, playsinline: true, class: 'nb-mediael' }));
      } else if (m.video) {
        const v = h('video', { src: m.video, poster: m.thumb + '?name=small', controls: true, preload: 'none', playsinline: true, class: 'nb-mediael' });
        v.volume = state.settings.volume;
        v.addEventListener('play', () => { v.volume = state.settings.volume; });
        v.addEventListener('volumechange', () => {
          if (Math.abs(v.volume - state.settings.volume) > 0.001 && !v.muted) {
            state.settings.volume = v.volume;
            document.querySelectorAll('video').forEach((o) => { if (o !== v) o.volume = v.volume; });
            save();
          }
        });
        box.append(v);
      } else {
        const img = h('img', { src: m.thumb + '?name=small', alt: m.alt || '画像', loading: 'lazy', class: 'nb-mediael' });
        box.append(h('button', { class: 'nb-imgbtn', 'aria-label': '画像を拡大', onclick: () => lightbox(m.thumb + '?name=large', m.alt) }, img));
      }
    }
    return box;
  }

  function lightbox(src, alt) {
    const close = () => ov.remove();
    const ov = h('div', { class: 'nb-overlay', onclick: (e) => { if (e.target === ov) close(); } },
      h('img', { src, alt: alt || '画像', class: 'nb-lightimg' }),
      h('button', { class: 'nb-iconbtn nb-close', 'aria-label': '閉じる', onclick: close }, icon('x', 20)));
    document.body.append(ov);
  }

  // ---------- post card ----------
  function chip(kind, label, count, active, onclick) {
    const b = h('button', { class: 'nb-chip ' + kind + (active ? ' on' : ''), 'aria-pressed': active ? 'true' : 'false', 'aria-label': label, title: label, onclick },
      icon(kind === 'like' ? 'heart' : kind === 'rt' ? 'repeat' : kind === 'bm' ? 'bookmark' : 'reply', 13),
      count != null ? h('span', { text: fmtCount(count) }) : null);
    return b;
  }

  function renderTweet(tw, isQuote) {
    const link = `https://x.com/${tw.user.screenName}/status/${tw.id}`;
    const el = h('article', { class: isQuote ? 'nb-quote' : 'nb-post' });
    if (tw.retweetedBy && !isQuote) el.append(h('div', { class: 'nb-meta-line' }, icon('repeat', 12), ` ${tw.retweetedBy.name} がリポスト`));
    const head = h('div', { class: 'nb-head' },
      h('b', { class: 'nb-name', text: tw.user.name }),
      h('span', { class: 'nb-handle', text: '@' + tw.user.screenName }),
      h('a', { class: 'nb-time', href: link, target: '_blank', rel: 'noopener noreferrer', title: tw.createdAt.toLocaleString('ja-JP'), text: relTime(tw.createdAt) }));
    const body = h('div', { class: 'nb-body' }, head);
    if (tw.replyTo && !isQuote) body.append(h('div', { class: 'nb-meta-line', text: '@' + tw.replyTo + ' への返信' }));
    body.append(h('p', { class: 'nb-text' }, renderText(tw)));
    const media = renderMedia(tw.media);
    if (media) body.append(media);
    if (tw.quote) body.append(renderTweet(tw.quote, true));
    if (!isQuote) {
      const acts = h('div', { class: 'nb-acts' });
      const redraw = () => {
        acts.replaceChildren(
          chip('reply', '返信', tw.counts.reply, false, () => compose(tw)),
          chip('rt', tw.retweeted ? 'リポストを取り消す' : 'リポスト', tw.counts.retweet, tw.retweeted, () => toggle('retweeted', 'retweet')),
          chip('like', tw.liked ? 'いいねを取り消す' : 'いいね', tw.counts.like, tw.liked, () => toggle('liked', 'like')),
          chip('bm', tw.bookmarked ? 'ブックマークを外す' : 'ブックマーク', null, tw.bookmarked, () => toggle('bookmarked', 'bookmark')));
      };
      const countKey = { retweeted: 'retweet', liked: 'like', bookmarked: 'bookmark' };
      async function toggle(flag, action) {
        const was = tw[flag];
        tw[flag] = !was; tw.counts[countKey[flag]] += was ? -1 : 1; redraw();
        try {
          await N.api.actions[(was ? 'un' : '') + action](tw.id);
        } catch (e) {
          tw[flag] = was; tw.counts[countKey[flag]] += was ? 1 : -1; redraw();
          toast('うまくいきませんでした: ' + e.message);
        }
      }
      redraw();
      body.append(acts);
    }
    const av = tw.user.avatar ? h('img', { class: 'nb-avatar', src: tw.user.avatar, alt: '', loading: 'lazy' }) : h('div', { class: 'nb-avatar' });
    el.append(h('div', { class: 'nb-row' }, isQuote ? null : h('a', { href: 'https://x.com/' + tw.user.screenName, target: '_blank', rel: 'noopener noreferrer', 'aria-label': tw.user.name + 'のプロフィール' }, av), body));
    return el;
  }

  function renderNotice(n) {
    const el = h('article', { class: 'nb-post nb-notice' });
    const avs = h('div', { class: 'nb-notice-avs' }, n.users.slice(0, 6).map((u) => h('img', { class: 'nb-avatar sm', src: u.avatar, alt: u.name, title: u.name })));
    const kind = /like|heart/i.test(n.icon || '') ? 'like' : /retweet/i.test(n.icon || '') ? 'rt' : /person|follow/i.test(n.icon || '') ? 'follow' : 'other';
    el.append(h('div', { class: 'nb-notice-icon ' + kind }, icon(kind === 'like' ? 'heart' : kind === 'rt' ? 'repeat' : 'plus', 14)),
      h('div', { class: 'nb-body' }, avs, h('p', { class: 'nb-text', text: n.text })));
    return el;
  }
  const renderItem = (it) => it.kind === 'tweet' ? renderTweet(it.tweet) : renderNotice(it.notice);

  // ---------- columns ----------
  function fetcher(col) {
    const tl = N.api.tl;
    switch (col.type) {
      case 'list': return (c) => tl.list(col.param, c);
      case 'search': return (c) => tl.search(col.param, c);
      case 'user': return (c) => tl.user(col.param, c);
      case 'buzz': return (c) => tl.buzz(col.param, c);
      case 'hashtag': return (c) => tl.search('#' + col.param, c);
      default: return (c) => tl[col.type](c);
    }
  }

  function setStatus(col, text, isError) {
    const r = runtime[col.id];
    if (!r || !r.status) return;
    r.status.textContent = text || '';
    r.status.hidden = !text;
    r.status.classList.toggle('err', !!isError);
  }

  async function load(col, mode) {
    const r = runtime[col.id];
    if (!r || r.busy) return;
    if (r.pausedUntil && Date.now() < r.pausedUntil) return;
    r.busy = true;
    r.refreshBtn && r.refreshBtn.classList.add('spin');
    try {
      const resp = await fetcher(col)(mode === 'more' ? r.bottom : undefined);
      if (runtime[col.id] !== r) return; // view was rebuilt (e.g. account switch) while loading
      const { items, bottom } = N.parse.parseTimeline(resp);
      setStatus(col, '');
      if (mode === 'more') {
        if (bottom) r.bottom = bottom;
        for (const it of items) if (!r.keys.has(it.key)) { r.keys.add(it.key); r.list.append(renderItem(it)); }
      } else {
        if (!r.bottom && bottom) r.bottom = bottom;
        const fresh = items.filter((it) => !r.keys.has(it.key));
        fresh.forEach((it) => r.keys.add(it.key));
        if (!fresh.length) { if (!r.list.childElementCount) setStatus(col, 'まだ何もありません'); return; }
        const atTop = r.scroller.scrollTop < 40;
        const frag = document.createDocumentFragment();
        fresh.forEach((it) => frag.append(renderItem(it)));
        if (atTop || !r.list.childElementCount) {
          r.list.prepend(frag);
        } else {
          const before = r.scroller.scrollHeight;
          r.list.prepend(frag);
          r.scroller.scrollTop += r.scroller.scrollHeight - before;
          r.unread += fresh.length;
        }
        updateUnread(col);
        // keep memory in check
        while (r.list.childElementCount > 400) r.list.lastElementChild.remove();
      }
    } catch (e) {
      if (e.code === 'RATE') {
        r.pausedUntil = e.reset;
        setStatus(col, `読み込み上限に達したので ${new Date(e.reset).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })} まで休みます`, true);
      } else {
        setStatus(col, '読み込めませんでした: ' + e.message, true);
      }
    } finally {
      r.busy = false;
      r.refreshBtn && r.refreshBtn.classList.remove('spin');
    }
  }

  function updateUnread(col) {
    const r = runtime[col.id];
    if (!r) return;
    r.pill.hidden = !r.unread;
    r.pill.textContent = `新着 ${r.unread}件`;
    const badge = document.querySelector(`[data-chan="${col.id}"] .nb-badge`);
    if (badge) { badge.textContent = r.unread || ''; badge.hidden = !r.unread; }
  }

  function buildColumn(col, index, total) {
    const t = TYPES[col.type] || TYPES.home;
    const r = runtime[col.id] = { items: [], keys: new Set(), bottom: null, unread: 0, busy: false };
    const list = h('div', { class: 'nb-list' });
    const status = h('div', { class: 'nb-status', hidden: true });
    const scroller = h('div', { class: 'nb-scroll' }, status, list);
    const pill = h('button', { class: 'nb-pill', hidden: true, onclick: () => { scroller.scrollTo({ top: 0, behavior: 'smooth' }); } });
    scroller.addEventListener('scroll', () => {
      if (scroller.scrollTop < 40 && r.unread) { r.unread = 0; updateUnread(col); }
      if (scroller.scrollTop + scroller.clientHeight > scroller.scrollHeight - 300 && r.bottom && !r.busy) load(col, 'more');
    }, { passive: true });
    const sw = h('button', { class: 'nb-switch' + (col.paused ? '' : ' on'), role: 'switch', 'aria-checked': col.paused ? 'false' : 'true', 'aria-label': '自動更新', title: col.paused ? '自動更新：オフ（押すとオン）' : '自動更新：オン（押すとオフ）',
      onclick: () => {
        col.paused = !col.paused; save();
        sw.classList.toggle('on', !col.paused); sw.setAttribute('aria-checked', String(!col.paused));
        sw.title = col.paused ? '自動更新：オフ（押すとオン）' : '自動更新：オン（押すとオフ）';
        el.classList.toggle('paused', !!col.paused);
        toast(`${col.title}：自動更新を${col.paused ? '止めました' : '再開しました'}`);
      } }, h('span', { class: 'nb-knob' }));
    const refreshBtn = h('button', { class: 'nb-iconbtn', 'aria-label': '今すぐ更新', title: '今すぐ更新', onclick: () => load(col, 'new') }, icon('refresh', 15));
    const menuBtn = h('button', { class: 'nb-iconbtn', 'aria-label': 'カラムのメニュー', title: 'カラムのメニュー', onclick: (e) => columnMenu(e.currentTarget, col, index, total) }, icon('more', 15));
    const el = h('section', { class: 'nb-col' + (col.paused ? ' paused' : ''), 'data-col': col.id, 'aria-label': col.title },
      h('header', { class: 'nb-colhead' },
        h('span', { class: 'nb-mark', text: t.mark }),
        h('b', { class: 'nb-coltitle', text: col.title }),
        h('span', { class: 'nb-sp' }), sw, refreshBtn, menuBtn),
      h('div', { class: 'nb-colbody' }, pill, scroller));
    Object.assign(r, { el, list, status, scroller, pill, refreshBtn });
    setStatus(col, '読み込み中…');
    return el;
  }

  function columnMenu(anchor, col, index, total) {
    const w = ws();
    const close = () => { m.remove(); document.removeEventListener('mousedown', outside, true); };
    const outside = (e) => { if (!m.contains(e.target)) close(); };
    const move = (d) => { const a = w.columns; const [c] = a.splice(index, 1); a.splice(index + d, 0, c); save(); render(); close(); };
    const m = h('div', { class: 'nb-menu', role: 'menu' },
      index > 0 ? h('button', { role: 'menuitem', onclick: () => move(-1) }, icon('left', 14), ' 左へ移動') : null,
      index < total - 1 ? h('button', { role: 'menuitem', onclick: () => move(1) }, icon('right', 14), ' 右へ移動') : null,
      h('button', { role: 'menuitem', onclick: () => { const name = prompt('カラムの名前', col.title); if (name) { col.title = name.slice(0, 40); save(); render(); } close(); } }, icon('pen', 14), ' 名前を変える'),
      h('button', { role: 'menuitem', class: 'danger', onclick: () => { w.columns.splice(index, 1); save(); render(); close(); } }, icon('x', 14), ' このカラムを消す'));
    const rect = anchor.getBoundingClientRect();
    m.style.top = rect.bottom + 4 + 'px';
    m.style.left = Math.min(rect.left, innerWidth - 200) + 'px';
    document.body.append(m);
    setTimeout(() => document.addEventListener('mousedown', outside, true));
  }

  // ---------- refresh loop ----------
  let loopTimer = null;
  function startLoop() {
    clearInterval(loopTimer);
    if (!state.settings.autoRefresh) return;
    const cols = ws().columns;
    let i = 0;
    // Stagger columns: one column per tick so requests never burst.
    const tick = Math.max(5, Math.floor(state.settings.refreshSec / Math.max(1, cols.length))) * 1000;
    loopTimer = setInterval(() => {
      if (document.hidden) return;
      const active = cols.filter((c) => !c.paused);
      if (!active.length) return;
      load(active[i % active.length], 'new');
      i++;
    }, tick);
  }

  // ---------- modals ----------
  function modal(title, content, onClose) {
    const close = () => { ov.remove(); document.removeEventListener('keydown', esc); onClose && onClose(); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    const box = h('div', { class: 'nb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'nb-modalhead' }, h('b', { text: title }), h('button', { class: 'nb-iconbtn', 'aria-label': '閉じる', onclick: close }, icon('x', 18))),
      content);
    const ov = h('div', { class: 'nb-overlay', onmousedown: (e) => { if (e.target === ov) close(); } }, box);
    document.body.append(ov);
    document.addEventListener('keydown', esc);
    const f = box.querySelector('textarea, input, select'); if (f) f.focus();
    return close;
  }

  function weightedLength(s) {
    let n = 0;
    for (const ch of s) n += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1;
    return n;
  }

  function compose(replyTo) {
    const ta = h('textarea', { class: 'nb-input nb-ta', rows: 5, placeholder: replyTo ? '返信を書く' : 'いまどうしてる？', 'aria-label': '本文' });
    if (replyTo) ta.value = '';
    const left = h('span', { class: 'nb-count' });
    const send = h('button', { class: 'nb-primary', text: replyTo ? '返信する' : '投稿する' });
    const upd = () => { const rest = 280 - weightedLength(ta.value); left.textContent = `残り ${Math.floor(rest / 2)} 字`; left.classList.toggle('over', rest < 0); send.disabled = rest < 0 || !ta.value.trim(); };
    ta.addEventListener('input', upd); upd();
    let close;
    const doSend = async () => {
      if (send.disabled) return;
      send.disabled = true; send.textContent = '送信中…';
      try {
        await N.api.actions.post(ta.value, replyTo && replyTo.id);
        close(); toast(replyTo ? '返信しました' : '投稿しました');
      } catch (e) { toast('送信できませんでした: ' + e.message); send.disabled = false; send.textContent = '再送信'; }
    };
    send.addEventListener('click', doSend);
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) doSend(); });
    const ctx = replyTo ? h('div', { class: 'nb-replyctx' }, renderTweet(Object.assign({}, replyTo, { media: [], quote: null }), true)) : null;
    close = modal(replyTo ? '返信' : '投稿', h('div', { class: 'nb-form' }, ctx, ta, h('div', { class: 'nb-formfoot' }, left, h('span', { class: 'nb-hint', text: 'Ctrl+Enter で送信' }), send)));
  }

  function addHashtagColumn(tag) {
    const w = ws();
    const existing = w.columns.find((c) => c.type === 'hashtag' && c.param === tag);
    if (!existing) { w.columns.push({ id: uid(), type: 'hashtag', param: tag, title: '#' + tag }); save(); render(); toast('#' + tag + ' のカラムを追加しました'); }
    const id = (existing || w.columns[w.columns.length - 1]).id;
    requestAnimationFrame(() => { const el = document.querySelector(`[data-col="${id}"]`); el && el.scrollIntoView({ behavior: 'smooth', inline: 'end', block: 'nearest' }); });
  }

  function addColumnDialog() {
    const sel = h('select', { class: 'nb-input', 'aria-label': 'カラムの種類' }, Object.entries(TYPES).map(([k, v]) => h('option', { value: k, text: v.label })));
    const param = h('input', { class: 'nb-input', type: 'text', hidden: true });
    const label = h('label', { class: 'nb-label', hidden: true });
    const buzzMin = h('select', { class: 'nb-input', 'aria-label': 'いいね数' }, [[1000, '1000いいね以上'], [5000, '5000いいね以上'], [10000, '1万いいね以上'], [50000, '5万いいね以上']].map(([v, l]) => h('option', { value: v, text: l, selected: v === 5000 })));
    const buzzKw = h('input', { class: 'nb-input', type: 'text', placeholder: 'キーワード（空なら全部）', 'aria-label': 'キーワード' });
    const buzzJa = h('label', { class: 'nb-check' }, h('input', { type: 'checkbox', checked: true }), ' 日本語の投稿だけ');
    const buzzBox = h('div', { class: 'nb-form', style: 'padding:0', hidden: true }, h('span', { class: 'nb-label', text: 'どのくらいバズっているか（直近1日ほど）' }), buzzMin, buzzKw, buzzJa);
    const sync = () => { const t = TYPES[sel.value]; param.hidden = label.hidden = !t.param; label.textContent = t.param || ''; param.placeholder = t.param || ''; buzzBox.hidden = sel.value !== 'buzz'; };
    sel.addEventListener('change', sync); sync();
    const add = h('button', { class: 'nb-primary', text: '追加する' });
    const close = modal('カラムを追加', h('div', { class: 'nb-form' }, h('label', { class: 'nb-label', text: '種類' }), sel, label, param, buzzBox, h('div', { class: 'nb-formfoot' }, h('span', { class: 'nb-sp' }), add)));
    add.addEventListener('click', () => {
      const type = sel.value;
      let p = param.value.trim();
      let title = TYPES[type].label.replace(/（.*）/, '');
      if (TYPES[type].param) {
        if (!p) { param.focus(); return; }
        if (type === 'list') { const m = p.match(/(\d{5,})/); if (!m) { toast('リストのURLかIDを入れてください'); return; } p = m[1]; title = 'リスト'; }
        if (type === 'user') { p = p.replace(/^.*x\.com\//, '').replace(/^@/, '').split(/[/?]/)[0]; title = '@' + p; }
        if (type === 'search') title = p;
        if (type === 'hashtag') { p = p.replace(/^[#＃]/, '').trim(); title = '#' + p; }
      }
      if (type === 'buzz') {
        const kw = buzzKw.value.trim().replace(/\|/g, ' ');
        p = `${buzzMin.value}|${kw}|${buzzJa.querySelector('input').checked ? 'ja' : ''}`;
        title = 'バズ' + (kw ? ': ' + kw : '') + ` (${Number(buzzMin.value) >= 10000 ? Number(buzzMin.value) / 10000 + '万' : buzzMin.value}+)`;
      }
      ws().columns.push({ id: uid(), type, param: p || undefined, title });
      save(); render(); close();
      requestAnimationFrame(() => { const m = document.querySelector('.nb-main'); m.scrollTo({ left: m.scrollWidth, behavior: 'smooth' }); });
    });
  }

  function settingsDialog() {
    const s = state.settings;
    const row = (label, ctl) => h('div', { class: 'nb-setrow' }, h('span', { class: 'nb-label', text: label }), ctl);
    const seg = (opts, val, on) => h('div', { class: 'nb-seg', role: 'radiogroup' }, opts.map(([v, l]) => h('button', { role: 'radio', 'aria-checked': String(val === v), class: val === v ? 'on' : '', onclick: (e) => { on(v); e.currentTarget.parentNode.querySelectorAll('button').forEach((b) => { const sel = b === e.currentTarget; b.classList.toggle('on', sel); b.setAttribute('aria-checked', String(sel)); }); } }, l)));
    const set = (k, v) => { s[k] = v; applySettings(); save(); };
    const picker = h('input', { type: 'color', value: s.accent, 'aria-label': '好きな色を選ぶ', class: 'nb-colorpick', oninput: (e) => set('accent', e.target.value) });
    const sw = h('div', { class: 'nb-swatches' }, SWATCHES.map((c) => h('button', { class: 'nb-sw', style: `background:${c}`, 'aria-label': c, onclick: () => { set('accent', c); picker.value = c; } })), picker);
    const range = (k, min, max, step, fmt) => {
      const out = h('span', { class: 'nb-rangeval', text: fmt(s[k]) });
      return h('div', { class: 'nb-rangewrap' }, h('input', { type: 'range', min, max, step, value: s[k], 'aria-label': k, oninput: (e) => { set(k, Number(e.target.value)); out.textContent = fmt(Number(e.target.value)); } }), out);
    };
    modal('設定', h('div', { class: 'nb-form' },
      row('テーマ', seg([['dark', 'ダーク'], ['light', 'ライト'], ['auto', 'OSに合わせる']], s.theme, (v) => set('theme', v))),
      row('アクセント色', sw),
      row('文字の大きさ', range('fontSize', 11, 16, 0.5, (v) => v + 'px')),
      row('カラムの幅', range('colWidth', 220, 440, 10, (v) => v + 'px')),
      row('自動更新', seg([[true, 'オン'], [false, 'オフ']], s.autoRefresh, (v) => { set('autoRefresh', v); startLoop(); })),
      row('更新の間隔', seg([[30, '30秒'], [60, '1分'], [120, '2分'], [300, '5分']], s.refreshSec, (v) => { set('refreshSec', v); startLoop(); })),
      row('動画の音量（全動画共通）', range('volume', 0, 1, 0.05, (v) => Math.round(v * 100) + '%')),
      h('p', { class: 'nb-note', text: '自動更新は、カラムを順番に1つずつ読み込みます。カラムが多いときや間隔が短いときはXの読み込み上限にかかりやすくなるので、1分以上がおすすめです。画面を見ていないときは止まります。' }),
      h('div', { class: 'nb-formfoot' },
        h('button', { class: 'nb-ghost', text: 'X側の情報を取り直す', onclick: async () => { try { await N.api.refreshConfig(); toast('取り直しました'); } catch (e) { toast(e.message); } } }),
        h('span', { class: 'nb-sp' }),
        h('button', { class: 'nb-ghost danger', text: '設定を初期化', onclick: () => { if (confirm('カラムと設定を初期状態に戻しますか？')) { state = defaultState(); save(); applySettings(); render(); } } }))));
  }

  async function workspaceDialog(existing) {
    await refreshAccounts();
    const name = h('input', { class: 'nb-input', type: 'text', value: existing ? existing.name : '', placeholder: '例: 家族', 'aria-label': '名前' });
    const ok = h('button', { class: 'nb-primary', text: existing ? '変更する' : '作る' });
    const acct = h('select', { class: 'nb-input', 'aria-label': '使うアカウント' },
      h('option', { value: '', text: '指定しない（今ログイン中のアカウント）' }),
      accountList.map((a) => h('option', { value: a.user_id, text: `@${a.screen_name}（${a.name}）`, selected: existing && String(existing.accountId) === String(a.user_id) })));
    const close = modal(existing ? 'ワークスペースを編集' : 'ワークスペースを作る', h('div', { class: 'nb-form' }, h('label', { class: 'nb-label', text: '名前' }), name,
      h('label', { class: 'nb-label', text: 'このワークスペースで使うXアカウント' }), acct,
      h('p', { class: 'nb-note', text: 'ここに出るのは、このブラウザの x.com でログイン済みのアカウントです。増やすときは x.com の左下のアカウントメニューから「既存のアカウントを追加」でログインしてください。ワークスペースを切り替えると、このブラウザの x.com 全体のアカウントも切り替わります。' }),
      h('div', { class: 'nb-formfoot' },
        existing && state.workspaces.length > 1 ? h('button', { class: 'nb-ghost danger', text: '削除', onclick: () => { state.workspaces = state.workspaces.filter((w) => w !== existing); close(); goWorkspace(state.workspaces[0].id); } }) : null,
        h('span', { class: 'nb-sp' }), ok)));
    ok.addEventListener('click', () => {
      const n = name.value.trim().slice(0, 20); if (!n) return;
      const accountId = acct.value || undefined;
      let target;
      if (existing) { existing.name = n; existing.accountId = accountId; target = existing; }
      else { target = { id: uid(), name: n, accountId, columns: [{ id: uid(), type: 'home', title: 'ホーム' }, { id: uid(), type: 'notifications', title: '通知' }] }; state.workspaces.push(target); }
      close();
      goWorkspace(target.id);
    });
  }

  // ---------- accounts ----------
  async function refreshAccounts() {
    try { accountList = await N.api.accounts.list(); } catch (e) { accountList = []; }
    return accountList;
  }
  const accountById = (id) => accountList.find((a) => String(a.user_id) === String(id));
  // Make sure the browser's active X account matches the workspace's account.
  // Make sure the browser's active X account matches the workspace's account.
  // Returns true when it switched (the page then reloads to start clean).
  async function ensureAccount() {
    const w = ws();
    // A workspace without an account keeps the one that was active when first used.
    if (!w.accountId) { const cur = N.api.accounts.current(); if (cur) { w.accountId = String(cur); await save(); } return false; }
    if (String(N.api.accounts.current()) === String(w.accountId)) return false;
    if (sessionStorage.getItem('soranarabi.switching') === String(w.accountId)) {
      // Already tried once and the account still differs: don't loop.
      sessionStorage.removeItem('soranarabi.switching');
      toast('アカウントを切り替えられませんでした。x.com でそのアカウントにログインしているか確認してください');
      return false;
    }
    const a = accountById(w.accountId);
    document.body.replaceChildren(h('div', { class: 'nb-fatal' }, h('p', { text: `${a ? '@' + a.screen_name : 'アカウント'} に切り替えています…` })));
    try {
      await N.api.accounts.switchTo(w.accountId);
      sessionStorage.setItem('soranarabi.switching', String(w.accountId));
      location.reload();
      return true;
    } catch (e) {
      toast('アカウントを切り替えられませんでした: ' + e.message);
      return false;
    }
  }
  // Clicking a workspace always reloads the whole page so every column starts fresh.
  async function goWorkspace(id) {
    clearInterval(loopTimer);
    state.current = id;
    await save();
    document.body.replaceChildren(h('div', { class: 'nb-fatal' }, h('p', { text: '切り替えています…' })));
    if (!(await ensureAccount())) location.reload();
  }

  // ---------- layout ----------
  function render() {
    for (const id in runtime) delete runtime[id];
    const w = ws();
    const rail = h('nav', { class: 'nb-rail', 'aria-label': 'ワークスペース' },
      state.workspaces.map((x) => {
        const a = accountById(x.accountId || N.api.accounts.current());
        return h('div', { class: 'nb-wswrap' + (x.id === w.id ? ' on' : '') },
          h('button', { class: 'nb-ws' + (x.id === w.id ? ' on' : '') + (a ? ' img' : ''), title: x.name + (a ? '（@' + a.screen_name + '）' : '') + '\nダブルクリックで編集', 'aria-label': x.name, 'aria-current': x.id === w.id ? 'true' : null,
            onclick: () => { if (x.id !== w.id) goWorkspace(x.id); }, ondblclick: () => workspaceDialog(x) },
            a ? h('img', { src: (a.avatar_image_url || '').replace('_normal.', '_bigger.'), alt: '' }) : Array.from(x.name)[0]),
          h('span', { class: 'nb-wslabel', text: x.name }));
      }),
      h('button', { class: 'nb-ws add', title: 'ワークスペースを作る', 'aria-label': 'ワークスペースを作る', onclick: () => workspaceDialog() }, icon('plus', 18)),
      h('span', { class: 'nb-sp' }),
      h('button', { class: 'nb-ws ghost', title: '設定', 'aria-label': '設定', onclick: settingsDialog }, icon('gear', 18)));

    const groups = {};
    w.columns.forEach((c) => { const g = (TYPES[c.type] || TYPES.home).group; (groups[g] = groups[g] || []).push(c); });
    const side = h('aside', { class: 'nb-side' },
      h('div', { class: 'nb-sidehead' }, h('div', { class: 'nb-wsname' }, h('b', { text: w.name }), (() => { const a = accountById(w.accountId || N.api.accounts.current()); return a ? h('span', { class: 'nb-acct' }, h('img', { class: 'nb-avatar xs', src: a.avatar_image_url, alt: '' }), '@' + a.screen_name) : null; })()), h('button', { class: 'nb-iconbtn', 'aria-label': 'ワークスペースの名前を変える', title: '名前を変える', onclick: () => workspaceDialog(w) }, icon('pen', 14))),
      h('div', { class: 'nb-chans' },
        Object.entries(groups).map(([g, cols]) => [
          h('div', { class: 'nb-group', text: g }),
          cols.map((c) => h('button', { class: 'nb-chan', 'data-chan': c.id, onclick: () => { const el = document.querySelector(`[data-col="${c.id}"]`); el && el.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' }); } },
            h('span', { class: 'nb-mark', text: (TYPES[c.type] || TYPES.home).mark }), h('span', { class: 'nb-chantitle', text: c.title }), h('span', { class: 'nb-badge', hidden: true }))),
        ]),
        h('button', { class: 'nb-chan add', onclick: addColumnDialog }, h('span', { class: 'nb-mark' }, icon('plus', 14)), h('span', { text: 'カラムを追加' }))),
      h('div', { class: 'nb-sidefoot' },
        updateInfo && updateInfo.hasUpdate ? h('a', { class: 'nb-update', href: updateInfo.url, target: '_blank', rel: 'noopener noreferrer', title: 'SORAnarabi_setup.bat をもう一度ダブルクリック → 拡張機能ページで ↻ を押すと更新できます' },
          h('b', { text: `新しい版 ${updateInfo.latest} があります` }), h('span', { text: 'setup.bat をダブルクリック → 拡張機能ページで ↻' })) : null,
        h('button', { class: 'nb-primary wide', onclick: () => compose(null) }, icon('pen', 15), ' 投稿する')));

    const main = h('main', { class: 'nb-main' }, w.columns.map((c, i) => buildColumn(c, i, w.columns.length)),
      h('button', { class: 'nb-addcol', onclick: addColumnDialog, 'aria-label': 'カラムを追加' }, icon('plus', 22), h('span', { text: 'カラムを追加' })));
    document.body.replaceChildren(h('div', { class: 'nb-app' }, rail, side, main));
    w.columns.forEach((c) => load(c, 'new'));
    startLoop();
  }

  function fatal(title, detail, action) {
    document.body.replaceChildren(h('div', { class: 'nb-fatal' }, h('h1', { text: title }), h('p', { text: detail }), action || null));
  }

  async function start() {
    const saved = (await ext.storage.local.get(STATE_KEY))[STATE_KEY];
    state = saved && saved.workspaces && saved.workspaces.length ? saved : defaultState();
    state.settings = Object.assign(defaultState().settings, state.settings || {});
    applySettings();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applySettings);
    document.body.replaceChildren(h('div', { class: 'nb-fatal' }, h('p', { text: '準備中…' })));
    try {
      await N.api.init();
    } catch (e) {
      if (e.code === 'LOGIN') {
        fatal('x.com にログインしてください', 'SORAnarabi はこのブラウザでログインしている x.com をそのまま使います。パスワードはSORAnarabiには入力しません。', h('a', { class: 'nb-primary', href: 'https://x.com/login', text: 'x.com でログインする' }));
      } else {
        fatal('Xとつながりませんでした', e.message, h('button', { class: 'nb-primary', text: 'もう一度試す', onclick: () => location.reload() }));
      }
      return;
    }
    try {
      ext.runtime.sendMessage({ type: 'checkUpdate' }, (info) => { void (ext.runtime.lastError); if (info && info.hasUpdate) { updateInfo = info; if (document.querySelector('.nb-app')) render(); } });
    } catch (e) { /* ignore */ }
    await refreshAccounts();
    if (await ensureAccount()) return;
    sessionStorage.removeItem('soranarabi.switching');
    render();
  }

  N.app = { start, _renderTweet: renderTweet };
  if (!N.noAutoStart) {
    if (N.ready) start(); else document.addEventListener('narabi:ready', start, { once: true });
  }
})(window.NARABI);

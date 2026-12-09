// Dev-only: fake chrome.storage and fake X responses so the UI can be
// checked without an X account. Not part of the extension.
(function () {
  const store = {};
  window.chrome = { storage: { local: {
    get: async (k) => { const v = localStorage.getItem('mock:' + k); return { [k]: v ? JSON.parse(v) : undefined }; },
    set: async (o) => { for (const k in o) localStorage.setItem('mock:' + k, JSON.stringify(o[k])); },
  } }, runtime: {} };
  document.body.id = 'narabi';
  window.NARABI = { noAutoStart: true };
  const people = [
    ['はるか', 'haruka_k', '#E8B04B'], ['Takumi', 'takumi_dev', '#7FA7E8'], ['みのり', 'minori', '#E38FB4'],
    ['Sota', 'sota_run', '#6DC08E'], ['おばあちゃん', 'obaa_chan', '#E58A7A'],
  ];
  const svgAvatar = (c, ch) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="${c}"/><text x="24" y="31" font-size="22" text-anchor="middle" font-family="sans-serif" fill="#1C1D20">${ch}</text></svg>`);
  const photo = (c) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="${c}"/></svg>`) + '#';
  const user = (i) => ({ rest_id: 'u' + i, core: { name: people[i][0], screen_name: people[i][1] }, avatar: { image_url: svgAvatar(people[i][2], people[i][0][0]) }, legacy: {} });
  let n = 1000;
  const texts = ['今日の夕飯はカレーにしました。写真あとで送るね。', '新しいキーボード届いた。打鍵感がとても良い。週末に設定いじる予定 https://t.co/abc123', '駅前の桜、もう咲き始めてる。来週末みんなで行こう #お花見', '朝ラン10km完了。', '庭のトマトが赤くなりました。@haruka_k 見に来て'];
  function tweet(i, extra = {}) {
    const id = String(n++);
    return Object.assign({ __typename: 'Tweet', rest_id: id, core: { user_results: { result: user(i % 5) } }, legacy: {
      full_text: texts[i % 5], created_at: new Date(Date.now() - (n % 50) * 60000).toString(), favorite_count: (i * 7) % 50, retweet_count: i % 4, reply_count: i % 3, quote_count: 0,
      favorited: i % 4 === 1, retweeted: i % 6 === 2, bookmarked: i % 5 === 3, entities: { urls: [{ url: 'https://t.co/abc123', expanded_url: 'https://example.com/keyboard', display_url: 'example.com/keyboard' }] },
    } }, extra);
  }
  function entry(t, promoted) {
    return { entryId: (promoted ? 'promoted-tweet-' : 'tweet-') + t.rest_id, content: { entryType: 'TimelineTimelineItem', itemContent: Object.assign({ itemType: 'TimelineTweet', tweet_results: { result: t } }, promoted ? { promotedMetadata: {} } : {}) } };
  }
  function timeline(kind) {
    const entries = [];
    for (let i = 0; i < 12; i++) {
      let t = tweet(i + kind.length);
      if (i === 1) t.legacy.extended_entities = { media: [{ type: 'photo', media_url_https: photo('#8DA9C4'), expanded_url: 'x', url: 'https://t.co/m1' }, { type: 'photo', media_url_https: photo('#C49A8D'), expanded_url: 'x' }] };
      if (i === 3) t = tweet(i, { legacy: Object.assign(tweet(i).legacy, { retweeted_status_result: { result: tweet(2) } }) });
      if (i === 4) t.quoted_status_result = { result: tweet(1) };
      if (i === 5) t.legacy.extended_entities = { media: [{ type: 'video', media_url_https: photo('#333'), expanded_url: 'x', video_info: { variants: [{ content_type: 'video/mp4', bitrate: 832000, url: 'about:blank' }] } }] };
      entries.push(entry(t, false));
      if (i === 2) entries.push(entry(tweet(9), true));
    }
    entries.push({ entryId: 'cursor-bottom-1', content: { cursorType: 'Bottom', value: 'c' + n } });
    return { data: { home: { home_timeline_urt: { instructions: [{ type: 'TimelineAddEntries', entries }] } } } };
  }
  function notifications() {
    const entries = [
      { entryId: 'notification-1', content: { itemContent: { itemType: 'TimelineNotification', id: 'n1', icon: { id: 'heart_icon' }, rich_message: { text: 'はるかさんと他2人があなたのポストをいいねしました' }, template: { aggregateUserActionsV1: { fromUsers: [0, 1, 2].map((i) => ({ user_results: { result: user(i) } })) } } } } },
      { entryId: 'notification-2', content: { itemContent: { itemType: 'TimelineNotification', id: 'n2', icon: { id: 'retweet_icon' }, rich_message: { text: 'Takumiさんがあなたのポストをリポストしました' }, template: { aggregateUserActionsV1: { fromUsers: [{ user_results: { result: user(1) } }] } } } } },
      { entryId: 'notification-3', content: { itemContent: { itemType: 'TimelineNotification', id: 'n3', icon: { id: 'person_icon' }, rich_message: { text: 'Sotaさんにフォローされました' }, template: { aggregateUserActionsV1: { fromUsers: [{ user_results: { result: user(3) } }] } } } } },
      entry(tweet(4), false),
    ];
    return { data: { viewer_v2: { user_results: { result: { notification_timeline: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries }] } } } } } } };
  }
  const ok = async () => ({});
  window.NARABI.api = {
    init: async () => {},
    refreshConfig: async () => {},
    accounts: (() => { let cur = sessionStorage.getItem('mockcur') || '1'; return {
      list: async () => [{ user_id: '1', name: 'メイン', screen_name: 'main_acct', avatar_image_url: svgAvatar('#6C78E6', 'メ') }, { user_id: '2', name: 'サブ', screen_name: 'sub_acct', avatar_image_url: svgAvatar('#3FA06A', 'サ') }],
      current: () => cur, switchTo: async (id) => { cur = String(id); sessionStorage.setItem('mockcur', cur); } }; })(),
    tl: { buzz: async () => timeline('buzz'), home: async () => timeline('home'), forYou: async () => timeline('fy'), notifications: async () => notifications(), mentions: async () => timeline('mentions1'), bookmarks: async () => timeline('bm'), list: async () => timeline('list12'), search: async () => timeline('s'), user: async () => timeline('user') },
    actions: { like: ok, unlike: ok, retweet: ok, unretweet: ok, bookmark: ok, unbookmark: ok, post: ok },
  };
})();

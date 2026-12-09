// Turns X's GraphQL timeline responses into simple objects for the UI.
// Promoted (ad) entries are dropped here.
(function (N) {
  function findInstructions(obj) {
    // Instructions live at different depths depending on the timeline type.
    let found = null;
    (function walk(o, depth) {
      if (found || !o || typeof o !== 'object' || depth > 8) return;
      if (Array.isArray(o.instructions)) { found = o.instructions; return; }
      for (const k in o) walk(o[k], depth + 1);
    })(obj, 0);
    return found || [];
  }

  function isPromoted(entry, itemContent) {
    if (/^promoted|promoted-tweet|^promotedTweet/i.test(entry.entryId || '')) return true;
    if (itemContent && (itemContent.promotedMetadata || itemContent.promoted_metadata)) return true;
    return false;
  }

  function unwrapTweet(r) {
    if (!r) return null;
    if (r.__typename === 'TweetWithVisibilityResults' && r.tweet) return r.tweet;
    if (r.__typename === 'TweetTombstone' || r.__typename === 'TweetUnavailable') return null;
    return r.legacy ? r : null;
  }

  function userOf(u) {
    if (!u) return { name: '?', screenName: '?', avatar: '' };
    const l = u.legacy || {};
    const core = u.core || {};
    return {
      id: u.rest_id,
      name: core.name || l.name || '?',
      screenName: core.screen_name || l.screen_name || '?',
      avatar: (u.avatar && u.avatar.image_url) || l.profile_image_url_https || '',
    };
  }

  function mediaOf(legacy) {
    const list = (legacy.extended_entities && legacy.extended_entities.media) || [];
    return list.map((m) => {
      const out = { type: m.type, thumb: m.media_url_https, url: m.expanded_url, w: m.original_info && m.original_info.width, h: m.original_info && m.original_info.height, alt: m.ext_alt_text || '' };
      if (m.video_info && m.video_info.variants) {
        const mp4 = m.video_info.variants.filter((v) => v.content_type === 'video/mp4').sort((a, b) => (a.bitrate || 0) - (b.bitrate || 0));
        const pick = mp4.filter((v) => (v.bitrate || 0) <= 2200000).pop() || mp4[0];
        out.video = pick && pick.url;
      }
      return out;
    });
  }

  function tweetOf(raw, depth = 0) {
    const t = unwrapTweet(raw);
    if (!t) return null;
    const l = t.legacy;
    const user = userOf(t.core && t.core.user_results && t.core.user_results.result);
    if (l.retweeted_status_result && depth === 0) {
      const inner = tweetOf(l.retweeted_status_result.result, 1);
      if (inner) { inner.retweetedBy = user; inner.sortId = t.rest_id; return inner; }
    }
    let text = l.full_text || '';
    let entities = l.entities || {};
    const note = t.note_tweet && t.note_tweet.note_tweet_results && t.note_tweet.note_tweet_results.result;
    if (note && note.text) { text = note.text; entities = note.entity_set || entities; }
    else if (l.display_text_range) {
      text = Array.from(text).slice(l.display_text_range[0], l.display_text_range[1]).join('');
    }
    const tw = {
      id: t.rest_id,
      sortId: t.rest_id,
      user,
      text,
      urls: (entities.urls || []).map((u) => ({ short: u.url, expanded: u.expanded_url, display: u.display_url })),
      createdAt: new Date(l.created_at),
      replyTo: l.in_reply_to_screen_name || null,
      counts: { reply: l.reply_count || 0, retweet: (l.retweet_count || 0) + (l.quote_count || 0), like: l.favorite_count || 0, bookmark: l.bookmark_count || 0 },
      liked: !!l.favorited,
      retweeted: !!l.retweeted,
      bookmarked: !!l.bookmarked,
      media: mediaOf(l),
      quote: null,
    };
    if (t.quoted_status_result && depth === 0) tw.quote = tweetOf(t.quoted_status_result.result, 1);
    return tw;
  }

  function noticeOf(ic) {
    const msg = ic.rich_message || ic.richMessage || ic.message;
    const text = (msg && msg.text) || '';
    const users = [];
    const seen = new Set();
    const add = (r) => { if (r && !seen.has(r.rest_id || r.id)) { seen.add(r.rest_id || r.id); users.push(userOf(r)); } };
    const tpl = ic.template && ic.template.aggregateUserActionsV1;
    if (tpl && tpl.fromUsers) for (const u of tpl.fromUsers) add(u.user_results && u.user_results.result);
    if (msg && msg.entities) for (const en of msg.entities) add(en.ref && en.ref.user_results && en.ref.user_results.result);
    return { text, users, icon: ic.notification_icon || (ic.icon && ic.icon.id) || '', id: ic.id, url: ic.notification_url && ic.notification_url.url };
  }

  function itemFrom(entry, ic) {
    if (!ic) return null;
    if (isPromoted(entry, ic)) return null;
    if (ic.itemType === 'TimelineTweet' || ic.__typename === 'TimelineTweet') {
      const tw = tweetOf(ic.tweet_results && ic.tweet_results.result);
      return tw ? { kind: 'tweet', key: 't' + tw.sortId, tweet: tw } : null;
    }
    if (ic.itemType === 'TimelineNotification' || ic.__typename === 'TimelineNotification') {
      const n = noticeOf(ic);
      return n.text ? { kind: 'notice', key: 'n' + (n.id || entry.entryId), notice: n } : null;
    }
    return null;
  }

  function parseTimeline(resp) {
    const items = [];
    let bottom = null, top = null;
    for (const ins of findInstructions(resp && resp.data)) {
      const entries = ins.entries || (ins.entry ? [ins.entry] : []);
      for (const e of entries) {
        const c = e.content || {};
        if (c.cursorType === 'Bottom' || c.__typename === 'TimelineTimelineCursor' && c.cursorType === 'Bottom') { bottom = c.value; continue; }
        if (c.cursorType === 'Top') { top = c.value; continue; }
        if (/^cursor-bottom/.test(e.entryId || '')) { bottom = c.value || (c.itemContent && c.itemContent.value); continue; }
        if (/^cursor-top/.test(e.entryId || '')) { top = c.value || (c.itemContent && c.itemContent.value); continue; }
        if (c.itemContent) {
          const it = itemFrom(e, c.itemContent);
          if (it) items.push(it);
        } else if (Array.isArray(c.items)) {
          // Conversation modules: show each tweet; skip "who to follow" etc.
          if (/who-to-follow|promoted|topics/i.test(e.entryId || '')) continue;
          for (const sub of c.items) {
            const it = itemFrom(e, sub.item && sub.item.itemContent);
            if (it) items.push(it);
          }
        }
      }
    }
    return { items, bottom, top };
  }

  N.parse = { parseTimeline, tweetOf };
})(window.NARABI);

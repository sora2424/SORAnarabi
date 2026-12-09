// Runs first, at document_start on https://x.com/i/narabi.
// Keeps X's own web app from running so the page is ours: every <script>
// that X's HTML adds is disabled before it can execute, then the page is
// emptied and rebuilt once parsing is done.
(function () {
  const root = document.documentElement;
  const kill = (n) => {
    if (n.tagName === 'SCRIPT') { n.type = 'text/narabi-blocked'; n.remove(); }
    else if (n.tagName === 'LINK' && /preload|modulepreload|stylesheet|manifest/.test(n.rel || '')) n.remove();
  };
  const mo = new MutationObserver((muts) => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      kill(n);
      if (n.querySelectorAll) n.querySelectorAll('script, link').forEach(kill);
    }
  });
  mo.observe(root, { childList: true, subtree: true });

  window.NARABI = { ready: false };
  function build() {
    mo.disconnect();
    while (root.firstChild) root.removeChild(root.firstChild);
    for (const a of Array.from(root.attributes)) root.removeAttribute(a.name);
    root.setAttribute('lang', 'ja');
    const head = document.createElement('head');
    const meta = document.createElement('meta');
    meta.setAttribute('charset', 'utf-8');
    const vp = document.createElement('meta');
    vp.name = 'viewport'; vp.content = 'width=device-width, initial-scale=1';
    const title = document.createElement('title');
    title.textContent = 'SORAnarabi';
    head.append(meta, vp, title);
    const body = document.createElement('body');
    body.id = 'narabi';
    root.append(head, body);
    window.NARABI.ready = true;
    document.dispatchEvent(new CustomEvent('narabi:ready'));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build, { once: true });
  else build();
})();

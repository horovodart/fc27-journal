/* App layer of the phone app «Тактический журнал». Added by scripts/app/deploy.py next to the journal's page;
   the journal's own files are not changed. Every feature is optional: on any error the journal works as before.
   1. ?go=latest opens the newest ready match (icon shortcut).
   2. A match that appeared after the app was first opened is announced on top until it is opened;
      its episodes carry the mark «новое» until they have been on screen.
   3. On launch a chip offers to continue from the episode where the last visit ended.
   4. When the app comes back after a long pause and the journal has changed, a chip offers to reload. */
(function () {
  'use strict';
  var KEY = 'tj.app.v1', J = window.JOURNAL, view = document.getElementById('view');
  if (!J || !J.base || !view) return;
  var store = null;
  try { var probe = '__tj'; localStorage.setItem(probe, '1'); localStorage.removeItem(probe); store = localStorage; } catch (e) { store = null; }
  function read() { try { return JSON.parse(store.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function write(s) { try { store.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  function num(id) { var n = parseInt(String(id).replace(/\D/g, ''), 10); return isNaN(n) ? 0 : n; }
  var ready = (J.base.matches || []).filter(function (m) { return m.status === 'ready'; }).sort(function (a, b) { return num(b.id) - num(a.id); });
  var byId = {}; ready.forEach(function (m) { byId[m.id] = m; });
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function parts() { return (location.hash || '').slice(1).split(':'); }
  function goTo(hash) { if (location.hash === hash) return; location.hash = hash; }

  /* 1. icon shortcut */
  var go = /[?&]go=([a-z]+)/.exec(location.search);
  if (go && history.replaceState) {
    var to = go[1] === 'latest' ? (ready[0] && ready[0].id) : go[1];
    history.replaceState(null, '', location.pathname + (to ? '#' + to : ''));
    if (to) window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
  if (!store) return;

  /* 2. new matches and new episodes */
  var s = read(), first = !s.known;
  if (first) { s.known = ready.map(function (m) { return m.id; }); s.fresh = {}; s.seen = {}; write(s); }
  s.fresh = s.fresh || {}; s.seen = s.seen || {};
  ready.forEach(function (m) { if (s.known.indexOf(m.id) < 0 && !s.fresh[m.id]) s.fresh[m.id] = 'new'; });   // 'new' until opened, then 'open'
  write(s);
  var banner = null;
  function drawBanner() {
    var waiting = ready.filter(function (m) { return s.fresh[m.id] === 'new'; });
    if (banner) { banner.remove(); banner = null; }
    if (!waiting.length) return;
    var m = waiting[0];
    banner = el('a', 'tj-new'); banner.href = '#' + m.id;
    banner.appendChild(el('b', '', 'Новое'));
    banner.appendChild(el('span', '', m.label + ': ' + m.title + (waiting.length > 1 ? ' и ещё ' + (waiting.length - 1) : '')));
    banner.appendChild(el('i', '', '›'));
    view.parentNode.insertBefore(banner, view);
  }
  function opened() {
    var id = parts()[0];
    if (s.fresh[id] === 'new') { s.fresh[id] = 'open'; if (s.known.indexOf(id) < 0) s.known.push(id); write(s); drawBanner(); }
  }
  function matchOf(ep) { var m = /^ep-(m\d+)-/.exec(ep.id); return m && m[1]; }
  var watch = window.IntersectionObserver ? new IntersectionObserver(function (list) {
    list.forEach(function (x) {
      var ep = x.target;
      if (x.isIntersecting) { if (!ep._tj) ep._tj = setTimeout(function () { seen(ep); }, 1500); }
      else if (ep._tj) { clearTimeout(ep._tj); ep._tj = null; }
    });
  }, { rootMargin: '-25% 0px -25% 0px' }) : null;
  function seen(ep) { s.seen[ep.id] = 1; write(s); if (watch) watch.unobserve(ep); }   // the mark stays until the screen is drawn again
  function decorate() {
    Array.prototype.forEach.call(view.querySelectorAll('article.ep'), function (ep) {
      if (ep.dataset.tj) return; ep.dataset.tj = '1';
      var m = matchOf(ep); if (!m || !s.fresh[m] || s.seen[ep.id]) return;
      var head = ep.querySelector('.ep-head'); if (!head) return;
      head.appendChild(el('span', 'tj-tag', 'новое'));
      if (watch) watch.observe(ep); else seen(ep);
    });
  }
  if (window.MutationObserver) new MutationObserver(function () { decorate(); }).observe(view, { childList: true, subtree: true });
  window.addEventListener('hashchange', opened);
  drawBanner(); opened(); decorate();

  /* chips */
  var chip = null, chipTimer = null;
  function hideChip() { if (chip) { chip.remove(); chip = null; } clearTimeout(chipTimer); }
  function showChip(title, sub, act, ms) {
    hideChip();
    chip = el('div', 'tj-chip'); chip.setAttribute('role', 'status');
    var b = el('button', 'go'); b.type = 'button'; b.appendChild(document.createTextNode(title)); if (sub) b.appendChild(el('small', '', sub));
    b.addEventListener('click', function () { hideChip(); act(); });
    var x = el('button', 'x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Закрыть'); x.addEventListener('click', hideChip);
    chip.appendChild(b); chip.appendChild(x);
    var step = document.getElementById('step'), r = step && !step.hidden && step.getBoundingClientRect();
    if (r && r.width && getComputedStyle(step).position === 'fixed') chip.classList.add('up');
    document.body.appendChild(chip);
    if (ms) chipTimer = setTimeout(hideChip, ms);
  }

  /* 3. continue where the last visit ended */
  function place() {
    var p = parts(), v = p[0], top = null;
    if (!byId[v] && v !== 'ex') return null;
    Array.prototype.forEach.call(view.querySelectorAll('article.ep'), function (ep) { if (ep.getBoundingClientRect().top < window.innerHeight * 0.5) top = ep; });
    if (!top) return null;
    var id = top.id.slice(3).replace(/-/g, '_'), clock = top.querySelector('.clock'), m = matchOf(top);
    return { hash: v === 'ex' ? '#ex:' + p[1] + ':' + id : '#' + v + ':' + id, name: (byId[m] ? byId[m].label : 'Эпизод') + (clock ? ', ' + clock.textContent : ''), t: Date.now() };
  }
  function remember() { var st = read(); st.last = place(); write(st); }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') remember(); });
  window.addEventListener('pagehide', remember);
  var last = s.last, plain = !go && parts()[0] === '';
  if (plain && last && last.hash && Date.now() - last.t < 21 * 864e5) {
    showChip('Продолжить', last.name, function () { goTo(last.hash); }, 12000);
    window.addEventListener('hashchange', function once() { window.removeEventListener('hashchange', once); if (chip) hideChip(); });
  }

  /* 4. the journal has changed while the app was kept open */
  var bornAt = Date.now(), checkedAt = 0, base = null;
  function grab(cb) { if (!window.fetch) return; fetch('data/journal.js', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : null; }).then(cb).catch(function () {}); }
  setTimeout(function () { grab(function (t) { base = t; }); }, 4000);
  document.addEventListener('visibilitychange', function () {
    var now = Date.now();
    if (document.visibilityState !== 'visible' || !base || now - bornAt < 20 * 6e4 || now - checkedAt < 10 * 6e4) return;
    checkedAt = now;
    grab(function (t) { if (t && t !== base) showChip('Журнал обновился', 'Нажми, чтобы показать новое', function () { remember(); location.reload(); }, 0); });
  });
})();

// Waka shared UI helpers (tiny). Lite-mode detection, parallax, state theming, rail.
(function () {
  var c = navigator.connection || {};
  var weak = c.saveData || /(^|-)(2g|3g)$/.test(c.effectiveType || '') || (navigator.deviceMemory && navigator.deviceMemory <= 2) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
  if (weak || localStorage.getItem('waka-lite') === '1') document.documentElement.classList.add('lite');
  if (localStorage.getItem('waka-lite') === '0') document.documentElement.classList.remove('lite');
  var r = document.documentElement.style;
  function set(x, y) { r.setProperty('--tx', x.toFixed(2)); r.setProperty('--ty', y.toFixed(2)); }
  if (!document.documentElement.classList.contains('lite')) {
    addEventListener('pointermove', function (e) { set(e.clientX / innerWidth - .5, e.clientY / innerHeight - .5); });
    addEventListener('deviceorientation', function (e) {
      if (e.gamma == null) return;
      set(Math.max(-1, Math.min(1, e.gamma / 30)), Math.max(-1, Math.min(1, ((e.beta || 45) - 45) / 30)));
    });
  }
  var ORDER = ['BOOKED', 'LOADING_BAGS', 'BOARDING', 'DEPARTED', 'ON_BREAK', 'ROLLING', 'ARRIVED'];
  var SHORT = { BOOKED: 'Booked', LOADING_BAGS: 'Bags', BOARDING: 'Board', DEPARTED: 'Gone', ON_BREAK: 'Break', ROLLING: 'Leave', ARRIVED: 'Done' };
  function b64(k) { var p = '='.repeat((4 - k.length % 4) % 4), r = atob((k + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, function (c) { return c.charCodeAt(0); }); }
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  var standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  window.Waka = {
    // 'unsupported' | 'need-install' (iPhone, not on home screen) | 'denied' | 'on' | 'off'
    pushState: function () {
      if (ios && !standalone) return 'need-install';
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
      if (Notification.permission === 'denied') return 'denied';
      return Notification.permission === 'granted' ? 'on' : 'off';
    },
    enablePush: async function (token) {
      var reg = await navigator.serviceWorker.register('/sw.js');
      if (await Notification.requestPermission() !== 'granted') return false;
      var key = (await (await fetch('/api/push/key')).json()).publicKey;
      var sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
      var r = await fetch('/api/p/' + token + '/push', { method: 'POST', body: JSON.stringify(sub) });
      return r.ok;
    },
    shareText: function (name, route, link) {
      return 'Hello ' + name + ', follow your ' + route + ' trip live here. Open it and tap "Turn on alerts": ' + location.origin + link;
    },
    share: function (text) {
      if (navigator.share) return navigator.share({ text: text }).catch(function () {});
      return navigator.clipboard.writeText(text);
    },
    setState: function (state) { document.body.setAttribute('data-state', state); },
    rail: function (state) {
      var i = ORDER.indexOf(state);
      return ORDER.map(function (s, k) { return '<i class="' + (k < i ? 'done' : k === i ? 'now' : '') + '"><b>' + SHORT[s] + '</b></i>'; }).join('');
    },
    esc: function (s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); },
  };
})();

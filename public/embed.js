/* TravDeals CRM lead form.
   Inline form:    <script src="https://YOUR-CRM/embed.js" data-key="KEY" async></script>
   Popup button:   add data-mode="popup" and, if you like, data-button="Plan my trip"
   Existing form:  add data-form="#my-form" to send a copy of a form you already have */
(function () {
  var me = document.currentScript || document.querySelector('script[data-key][src*="embed.js"]')
  if (!me) return
  var key = me.getAttribute('data-key'), base = new URL(me.src).origin, url = base + '/api/capture/' + encodeURIComponent(key)
  var opt = function (n, d) { return me.getAttribute('data-' + n) || d }

  /* Remember how the visitor arrived, so the campaign is known even if they enquire three pages later. */
  var KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'gclid', 'fbclid'], track = {}
  try {
    var q = new URLSearchParams(location.search), saved = JSON.parse(sessionStorage.getItem('td_utm') || '{}')
    KEYS.forEach(function (k) { var v = q.get(k) || saved[k]; if (v) track[k] = v.slice(0, 160) })
    sessionStorage.setItem('td_utm', JSON.stringify(track))
  } catch (e) {}
  function send(data) {
    KEYS.forEach(function (k) { if (track[k]) data[k] = track[k] })
    data.page_url = location.href.slice(0, 500)
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), keepalive: true })
      .then(function (r) { return r.json().catch(function () { return {} }).then(function (j) { if (!r.ok) throw new Error(j.error || ''); return j }) })
  }

  /* Copy mode: the site's own form keeps working exactly as before. */
  var sel = opt('form', '')
  if (sel) {
    document.addEventListener('submit', function (e) {
      if (!e.target.matches || !e.target.matches(sel)) return
      var d = {}; new FormData(e.target).forEach(function (v, k) { if (typeof v === 'string' && !/pass|card|cvv|otp/i.test(k)) d[k] = v })
      send(d).catch(function () {})
    }, true)
    return
  }

  function build(color) {
    var host = document.createElement('div'), root = host.attachShadow({ mode: 'open' }), dest = opt('destination', '')
    root.innerHTML = '<style>' +
      ':host{all:initial;display:block;font-family:inherit}*{box-sizing:border-box}form{font:16px/1.45 system-ui,sans-serif;color:#2e1a24;background:#fff;border:1px solid #eee1d3;border-radius:16px;padding:22px;max-width:460px;margin:0 auto}' +
      'h2{font:700 22px/1.2 system-ui,sans-serif;margin:0 0 14px;color:' + color + '}label{display:block;font-size:14px;margin:0 0 10px;color:#64505a}input,textarea,select{display:block;width:100%;font:16px/1.3 system-ui,sans-serif;color:#2e1a24;background:#fff;border:1px solid #dcc9b8;border-radius:10px;padding:10px 12px;margin-top:4px}' +
      'input:focus,textarea:focus,select:focus{outline:3px solid ' + color + '33;border-color:' + color + '}.two{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}button.go{width:100%;border:0;border-radius:10px;background:' + color + ';color:#fff;font:600 16px system-ui,sans-serif;padding:13px;cursor:pointer;margin-top:4px}button:disabled{opacity:.6}' +
      '.hp{position:absolute;left:-9999px}.msg{margin:10px 0 0;font-size:15px}.bad{color:#b83227}.done{text-align:center;padding:34px 22px}@media(max-width:380px){.two{grid-template-columns:1fr}}' +
      'button.open{position:fixed;right:18px;bottom:18px;z-index:99998;border:0;border-radius:999px;background:' + color + ';color:#fff;font:600 16px system-ui,sans-serif;padding:14px 22px;box-shadow:0 6px 24px #0003;cursor:pointer}' +
      'dialog{border:0;padding:0;background:none;width:min(460px,94vw)}dialog::backdrop{background:#2e1a2477}.x{position:absolute;right:10px;top:10px;border:0;background:none;font-size:24px;line-height:1;width:36px;height:36px;cursor:pointer;color:#64505a}button:focus-visible{outline:3px solid ' + color + '66;outline-offset:2px}</style>' +
      '<form novalidate><h2></h2><label>Your name<input name="name" autocomplete="name" required maxlength="120"></label><label>Phone or WhatsApp<input name="phone" type="tel" autocomplete="tel" required maxlength="20"></label>' +
      '<label class="sv">What do you need?<select name="service"><option value="package">Complete package</option><option value="flights">Flights</option><option value="hotels">Hotels</option><option value="cabs">Cabs</option><option value="activities">Activities</option><option value="visa">Visa</option></select></label><label class="de">Where do you want to go?<input name="destination" maxlength="120"></label><div class="two"><label>Travel date<input name="travel_date" type="date"></label><label>Adults<input name="adults" type="number" inputmode="numeric" min="1" max="99" value="2"></label></div>' +
      '<label>Anything else?<textarea name="message" rows="2" maxlength="1500"></textarea></label><span class="hp" aria-hidden="true"><input name="website_url" tabindex="-1" autocomplete="off"></span><button class="go" type="submit"></button><p class="msg" role="status"></p></form>'
    var f = root.querySelector('form'), msg = root.querySelector('.msg'), go = root.querySelector('.go')
    root.querySelector('h2').textContent = opt('title', 'Plan my trip'); go.textContent = opt('submit', 'Get my quote')
    var only = opt('service', ''); if (/^(package|flights|hotels|cabs|activities|visa)$/.test(only)) { f.service.value = only; root.querySelector('.sv').style.display = 'none' }
    if (dest) { f.destination.value = dest; root.querySelector('.de').style.display = 'none' }
    f.travel_date.min = new Date().toISOString().slice(0, 10)
    f.addEventListener('submit', function (e) {
      e.preventDefault(); msg.className = 'msg bad'
      if (!f.elements.name.value.trim()) { msg.textContent = 'Please enter your name.'; return f.elements.name.focus() }
      if (f.phone.value.replace(/\D/g, '').length < 8) { msg.textContent = 'Please enter a phone number we can reach you on.'; return f.phone.focus() }
      var d = {}; new FormData(f).forEach(function (v, k) { if (v) d[k] = v })
      go.disabled = true; msg.textContent = ''
      send(d).then(function () {
        try { window.dispatchEvent(new CustomEvent('travdeals:lead')); if (window.dataLayer) window.dataLayer.push({ event: 'travdeals_lead' }) } catch (x) {}
        var to = opt('thanks', ''); if (to) { location.href = to; return }
        f.className = 'done'; f.innerHTML = '<h2>Thank you!</h2><p>We have your enquiry and will call you soon.</p>'
      }).catch(function (x) { go.disabled = false; msg.textContent = x.message || 'This did not go through. Please check your connection and try again.' })
    })
    if (opt('mode', '') === 'popup') {
      var b = document.createElement('button'), dl = document.createElement('dialog'), x = document.createElement('button')
      b.className = 'open'; b.type = 'button'; b.textContent = opt('button', 'Plan my trip'); x.className = 'x'; x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.textContent = '×'
      dl.append(f, x); root.append(b, dl); b.onclick = function () { dl.showModal() }; x.onclick = function () { dl.close() }; dl.onclick = function (e) { if (e.target === dl) dl.close() }
      document.body.appendChild(host)
    } else me.parentNode.insertBefore(host, me.nextSibling)
  }
  function start() { fetch(url).then(function (r) { return r.json() }).then(function (j) { build(/^#[0-9a-f]{6}$/i.test(j.color) ? j.color : '#8a1f55') }).catch(function () { build('#8a1f55') }) }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start)
})()

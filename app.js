/* Dashboard Tuyển sinh Tân Thời Đại.
 * Trang tĩnh: không chứa số liệu. Số chỉ trả về từ web app Apps Script sau khi máy chủ kiểm tra đăng nhập.
 */
(function () {
  'use strict';
  var CFG = window.TTD_DASH || {};
  var API = CFG.apiUrl;
  var SKEY = 'ttd_dash_session';
  var state = { cfg: null, session: null, user: null, data: null, tab: 'ts', msal: null,
    call: { month: 'this', school: '', sort: 'long', show: 10 }, lk: { year: 'ALL', school: '' } };

  /* ---------------- tiện ích ---------------- */
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function n(v) { v = Number(v) || 0; return Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.').replace('-.', '-'); }
  function money(v) { return v ? n(v) : '–'; }
  function pct(a, b, d) { if (!b) return '–'; var x = a / b * 100; return x.toFixed(d == null ? 1 : d).replace('.', ',') + '%'; }
  function sum(arr, f) { return arr.reduce(function (a, x) { return a + (Number(f(x)) || 0); }, 0); }
  function z(v) { return Number(v) ? n(v) : '<span class="zero">0</span>'; }
  function cell(v, cls) { return '<td' + (cls ? ' class="' + cls + '"' : '') + '>' + v + '</td>'; }
  function meter(a, b, ref) {
    if (!b) return '–';
    var p = a / b * 100, w = Math.max(0, Math.min(100, p));
    var cls = ref == null ? '' : (p >= ref ? 's-good' : (p >= ref * 0.8 ? 's-warn' : 's-bad'));
    return '<span class="pct"><span class="bar"><i style="width:' + w.toFixed(0) + '%"></i></span><span class="' + cls + '">' + pct(a, b) + '</span></span>';
  }
  function table(head, rows, opt) {
    opt = opt || {};
    var h = '<div class="tbl-wrap"><table class="t"><thead><tr>' + head.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      var cls = r.cls ? ' class="' + r.cls + '"' : '';
      h += '<tr' + cls + '>' + r.cells.join('') + '</tr>';
    });
    return h + '</tbody></table></div>';
  }
  function show(id, on) { $(id).hidden = !on; }
  function setMsg(t) { $('loginMsg').textContent = t || ''; }

  /* ---------------- gọi API ---------------- */
  function post(body) {
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' })
      .then(function (r) { return r.json(); });
  }
  var ERR = {
    not_allowed: 'Tài khoản này chưa được cấp quyền xem số liệu. Vui lòng liên hệ phòng Marketing Tuyển sinh.',
    invalid_token: 'Đăng nhập chưa hợp lệ, anh/chị vui lòng thử lại.',
    expired: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.',
    not_configured: 'Trang đang được cấu hình đăng nhập, vui lòng quay lại sau.',
    server_error: 'Máy chủ đang bận, vui lòng thử lại sau ít phút.'
  };

  function hhmm(ms) { var t = new Date(ms); return ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2); }

  function applyData(r) {
    state.user = r.user; state.data = r.data; state.builtAt = r.builtAt || 0;
    $('userName').textContent = r.user.name + ' · ' + r.user.email;
    show('userBox', true); show('tabs', true); show('login', false); show('app', true);
    var y = window.scrollY || 0;
    render();
    if (y) window.scrollTo(0, y);
  }

  /* Máy chủ trả ngay bản số đang lưu; nếu bản đó đã cũ (quá 10 phút) thì đọc số mới ở nền rồi tự vẽ lại. */
  function refreshInBackground() {
    if (state.bgBusy) return;
    state.bgBusy = true; if (state.data) render();
    post({ action: 'data', session: state.session, refresh: true }).then(function (r) {
      state.bgBusy = false;
      if (r && r.ok) applyData(r); else if (state.data) render();
    }).catch(function () { state.bgBusy = false; if (state.data) render(); });
  }

  function loadData(refresh) {
    show('loading', true); $('loadingTxt').textContent = refresh ? 'Đang đọc lại số mới nhất…' : 'Đang tải số liệu…';
    return post({ action: 'data', session: state.session, refresh: !!refresh }).then(function (r) {
      show('loading', false);
      if (!r.ok) {
        if (r.error === 'unauthorized') { logout(true); setMsg(ERR.expired); return; }
        if (r.detail && window.console) console.warn('Máy chủ số liệu:', r.detail);
        throw new Error(r.error);
      }
      applyData(r);
      if (r.stale && !refresh) refreshInBackground();
    }).catch(function () {
      show('loading', false);
      if (!state.data) { show('login', true); setMsg('Chưa tải được số liệu, vui lòng thử lại.'); }
    });
  }

  function onLogin(provider, token) {
    setMsg(''); show('loading', true); $('loadingTxt').textContent = 'Đang kiểm tra tài khoản…';
    post({ action: 'login', provider: provider, token: token }).then(function (r) {
      show('loading', false);
      if (!r.ok) { setMsg(ERR[r.error] || ERR.server_error); return; }
      state.session = r.session;
      try { localStorage.setItem(SKEY, r.session); } catch (e) { }
      loadData(false);
    }).catch(function () { show('loading', false); setMsg(ERR.server_error); });
  }

  function logout(silent) {
    try { localStorage.removeItem(SKEY); } catch (e) { }
    state.session = null; state.data = null;
    show('app', false); show('tabs', false); show('userBox', false); show('login', true);
    if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
    if (!silent) setMsg('');
  }

  /* ---------------- đăng nhập ---------------- */
  function loadScript(src) {
    return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.async = true; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  }
  function initGoogle(cfg) {
    if (!cfg.googleClientId) return;          // không khai GOOGLE_CLIENT_ID → chỉ đăng nhập Microsoft 365
    show('gOr', true); show('gBtn', true); show('gHint', true);
    loadScript('https://accounts.google.com/gsi/client').then(function () {
      // Không giới hạn hd: Gmail cá nhân của lãnh đạo được cấp quyền ở sheet danh sách (máy chủ kiểm).
      google.accounts.id.initialize({
        client_id: cfg.googleClientId, auto_select: false, cancel_on_tap_outside: true,
        callback: function (resp) { onLogin('google', resp.credential); }
      });
      google.accounts.id.renderButton($('gBtn'), { theme: 'outline', size: 'large', text: 'signin_with', locale: 'vi', width: 320 });
    }).catch(function () { $('gBtn').innerHTML = '<span class="muted">Không tải được nút Google.</span>'; });
  }
  function initMicrosoft(cfg) {
    var btn = $('btnMs');
    if (!cfg.msClientId || !cfg.msTenantId) { btn.disabled = true; btn.title = 'Đăng nhập Microsoft 365 chưa bật'; return; }
    loadScript('assets/msal-browser.min.js').then(function () {
      state.msal = new msal.PublicClientApplication({
        auth: { clientId: cfg.msClientId, authority: 'https://login.microsoftonline.com/' + cfg.msTenantId,
          redirectUri: location.origin + location.pathname.replace(/[^/]*$/, '') + 'auth.html' },
        cache: { cacheLocation: 'sessionStorage' }
      });
    }).catch(function () { setMsg('Chưa tải được phần đăng nhập Microsoft, anh/chị tải lại trang giúp.'); });
    btn.addEventListener('click', function () {
      if (!state.msal) { setMsg('Đang chuẩn bị đăng nhập, anh/chị bấm lại sau vài giây.'); return; }
      setMsg('');
      state.msal.loginPopup({ scopes: ['User.Read'], prompt: 'select_account' }).then(function (res) {
        return state.msal.acquireTokenSilent({ scopes: ['User.Read'], account: res.account })
          .catch(function () { return state.msal.acquireTokenPopup({ scopes: ['User.Read'], account: res.account }); });
      }).then(function (tok) { onLogin('microsoft', tok.accessToken); })
        .catch(function (e) { if (!/user_cancelled/i.test(String(e && e.errorCode || e))) setMsg('Đăng nhập Microsoft chưa thành công, vui lòng thử lại.'); });
    });
  }

  /* ---------------- dựng giao diện ---------------- */
  function render() {
    var d = state.data, m = d.meta;
    var R = m.day / m.daysInMonth;
    $('meta').innerHTML = 'Số liệu tháng <b>' + m.month + '/' + m.year + '</b> tính đến <b>' + esc(m.reportDate) +
      '</b> · đã qua ' + pct(m.day, m.daysInMonth) + ' thời gian tháng · CRM cập nhật ' + esc(m.crmUpdated) +
      (state.builtAt ? ' · trang đọc số lúc ' + hhmm(state.builtAt) : '') +
      (state.bgBusy ? ' <span class="upd"><span class="spin sm"></span>Đang cập nhật số mới…</span>' : '');
    renderTS(d, R); renderCall(d); renderFP(d); renderLK(d); renderC90(d); renderFAPC(d); renderDocs(d);
    switchTab(state.tab);
  }
  function switchTab(t) {
    state.tab = t;
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === t); });
    ['ts', 'call', 'fp', 'lk', 'c90', 'fapc', 'docs'].forEach(function (k) { show('pane-' + k, k === t); });
    show('meta', t !== 'docs' && t !== 'c90' && t !== 'fapc');
    showToc(t === 'ts');
    try { history.replaceState(null, '', '#' + t); } catch (e) { }
  }

  /* ---------- Mục lục ghim bên trái (tab Báo cáo tuyển sinh) ---------- */
  var tocItems = [];
  function buildToc() {
    var pane = $('pane-ts'), nav = $('toc'), h = '<div class="toc-h">Mục lục</div><ul>';
    tocItems = [];
    Array.prototype.forEach.call(pane.querySelectorAll('h2.sec, h3.sub'), function (el, i) {
      el.id = 'muc-' + i;
      var lvl = el.tagName === 'H2' ? 1 : 2;
      var label = el.textContent.split(':')[0].replace(/\s*\(.*\)\s*$/, '').trim();
      tocItems.push(el);
      h += '<li class="l' + lvl + '"><a href="#' + el.id + '" data-i="' + (tocItems.length - 1) + '">' + esc(label) + '</a></li>';
    });
    nav.innerHTML = h + '</ul>';
    Array.prototype.forEach.call(nav.querySelectorAll('a'), function (a) {
      a.onclick = function (e) {
        e.preventDefault();
        var el = tocItems[+a.getAttribute('data-i')];
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (window.innerWidth < 1760) setTocOpen(false);
      };
    });
    markToc();
  }
  function setTocOpen(on) { $('toc').classList.toggle('open', on); $('tocBtn').setAttribute('aria-expanded', on ? 'true' : 'false'); }
  function showToc(on) { show('toc', on && tocItems.length > 0); show('tocBtn', on && tocItems.length > 0); if (!on) setTocOpen(false); if (on) markToc(); }
  function markToc() {
    if (!tocItems.length || $('pane-ts').hidden) return;
    var cur = 0;
    for (var i = 0; i < tocItems.length; i++) { if (tocItems[i].getBoundingClientRect().top < 140) cur = i; else break; }
    var links = $('toc').querySelectorAll('a'), act = null;
    Array.prototype.forEach.call(links, function (a, i) { var on = i === cur; a.classList.toggle('on', on); if (on) act = a; });
    // mục cha của mục đang xem cũng được tô
    var lis = $('toc').querySelectorAll('li');
    Array.prototype.forEach.call(lis, function (li) { li.classList.remove('par'); });
    for (var j = cur; j >= 0; j--) { if (lis[j] && lis[j].classList.contains('l1')) { lis[j].classList.add('par'); break; } }
    if (act && $('toc').scrollHeight > $('toc').clientHeight) {
      var r = act.getBoundingClientRect(), nr = $('toc').getBoundingClientRect();
      if (r.top < nr.top + 30 || r.bottom > nr.bottom - 10) act.scrollIntoView({ block: 'nearest' });
    }
  }
  var tocTick = false;
  window.addEventListener('scroll', function () {
    if (tocTick) return; tocTick = true;
    (window.requestAnimationFrame || setTimeout)(function () { tocTick = false; markToc(); });
  }, { passive: true });


  /* ---------- Tab 1: Báo cáo tuyển sinh ---------- */
  var CARE = ['Mới', 'Tiềm năng', 'Cần theo tiếp', 'Cần ưu tiên'];
  var LOAI = ['Sai số', 'Hết nhu cầu', 'Không tiềm năng'];
  var GD = ['Đã ghi danh', 'Đã nhập học, chưa đi học', 'Đang theo học'];

  function addRows(list) {
    var t = {};
    list.forEach(function (s) { Object.keys(s).forEach(function (k) { if (typeof s[k] === 'number') t[k] = (t[k] || 0) + s[k]; }); });
    return t;
  }
  function kpiRows(list, R, opts) {
    return list.map(function (s) {
      return { cls: s._cls, cells: [
        cell(esc(s.name)), cell(z(s.data)), cell(n(s.kpiData)), cell(meter(s.data, s.kpiData, R * 100)), cell(z(s._dq)), cell(s.kpiDataQC ? n(s.kpiDataQC) : '–'),
        cell(n(s.dataLY)), cell(z(s.gd)), cell(n(s.kpiGD)), cell(meter(s.gd, s.kpiGD, R * 100)),
        cell(n(s.gdLY)), cell(z(s.nhapHoc)), cell(s.kpiNH ? n(s.kpiNH) : '–'), cell(s.kpiNH ? meter(s.nhapHoc, s.kpiNH, R * 100) : '–')
      ] };
    });
  }
  var KPI_HEAD = ['Cơ sở', 'Data', 'KPI data<br>mọi nguồn', '% KPI', 'Data<br>QC', 'KPI<br>data QC', 'Data cùng kỳ<br>năm ngoái*', 'Ghi danh', 'KPI', '% KPI', 'Ghi danh cùng kỳ<br>năm ngoái*', 'Nhập học', 'KPI', '% KPI'];

  function ssRows(list) {
    return list.map(function (s) {
      var dlt = s.ssNow - s.ssPrev;
      return { cls: s._cls, cells: [cell(esc(s.name)), cell(n(s.ssPrev)), cell(n(s.ssNow)),
        cell(dlt === 0 ? '0' : '<span class="' + (dlt > 0 ? 's-good' : 's-bad') + '">' + (dlt > 0 ? '+' : '') + n(dlt) + '</span>'),
        cell(n(s.paid) + ' (' + pct(s.paid, s.ssNow, 0) + ')'), cell(z(s.baoLuu)), cell(z(s.chuaDiHoc)), cell(z(s.thoiHoc)), cell(z(s.thamQuan))] };
    });
  }

  function sourceTable(src, keys, names, withTotal, label, hl) {
    var cols = src.sources.slice(0, 7), rest = src.sources.slice(7);
    var head = [label || 'Cơ sở'].concat(cols).concat(rest.length ? ['Nguồn khác'] : []).concat(['Tổng']);
    var tot = {}, grand = 0;
    var pc = function (v) { return hl && v > 0 ? 'pos' : ''; };   // hl: tô nền ô lớn hơn 0
    var rows = keys.map(function (k, i) {
      var m = src.bySchool[k] || {}, rowSum = 0, cells = [cell(esc(names[i]))];
      cols.forEach(function (c) { var v = m[c] || 0; rowSum += v; tot[c] = (tot[c] || 0) + v; cells.push(cell(z(v), pc(v))); });
      if (rest.length) { var o = sum(rest, function (c) { return m[c]; }); rowSum += o; tot._o = (tot._o || 0) + o; cells.push(cell(z(o), pc(o))); }
      grand += rowSum; cells.push(cell('<b>' + n(rowSum) + '</b>', pc(rowSum)));
      return { cells: cells };
    });
    if (withTotal) {
      var tc = [cell(withTotal)];
      cols.forEach(function (c) { tc.push(cell(n(tot[c] || 0) + ' <span class="muted">(' + pct(tot[c] || 0, grand, 0) + ')</span>', pc(tot[c] || 0))); });
      if (rest.length) tc.push(cell(n(tot._o || 0) + ' <span class="muted">(' + pct(tot._o || 0, grand, 0) + ')</span>', pc(tot._o || 0)));
      tc.push(cell(n(grand), pc(grand)));
      rows.push({ cls: 'tot', cells: tc });
    }
    return { html: table(head, rows), total: grand, tot: tot };
  }

  function statusGroups(m) {
    var g = { care: 0, tq: m['Đã thăm quan'] || 0, knm: m['KNM'] || 0, loai: 0, gd: 0, other: 0, total: 0 };
    Object.keys(m).forEach(function (k) {
      var v = m[k] || 0; g.total += v;
      if (CARE.indexOf(k) >= 0) g.care += v;
      else if (LOAI.indexOf(k) >= 0) g.loai += v;
      else if (GD.indexOf(k) >= 0) g.gd += v;
      else if (k !== 'Đã thăm quan' && k !== 'KNM') g.other += v;
    });
    g.sai = m['Sai số'] || 0; g.het = m['Hết nhu cầu'] || 0; g.ktn = m['Không tiềm năng'] || 0;
    return g;
  }
  function statusTable(statusBySchool, keys, names, totalLabel) {
    var head = ['Cơ sở', 'Đang chăm sóc', 'Đã thăm quan', 'KNM', 'Sai số', 'Hết nhu cầu', 'Không tiềm năng', 'Đã ghi danh / đang học', 'Khác', 'Tổng', '% bị loại'];
    var acc = {};
    var rows = keys.map(function (k, i) {
      var g = statusGroups(statusBySchool[k] || {});
      Object.keys(g).forEach(function (x) { acc[x] = (acc[x] || 0) + g[x]; });
      return { cells: rowOf(names[i], g) };
    });
    function rowOf(name, g) {
      return [cell(esc(name)), cell(z(g.care)), cell(z(g.tq)), cell(z(g.knm)), cell(z(g.sai)), cell(z(g.het)), cell(z(g.ktn)), cell(z(g.gd)), cell(z(g.other)), cell('<b>' + n(g.total) + '</b>'), cell(pct(g.loai, g.total))];
    }
    if (totalLabel) rows.push({ cls: 'tot', cells: rowOf(totalLabel, acc) });
    return table(head, rows);
  }

  var COST_HEAD = ['Cơ sở', 'Ngân sách (gồm VAT)', 'Chi QC (chưa VAT)', 'Chi QC (gồm VAT)', 'Số tiền còn dư', 'Data quảng cáo', 'Chi/1 data', 'Ghi danh quảng cáo', 'Chi/1 ghi danh'];
  function costRows(list, dataSrc, gdSrc) {
    return list.map(function (s) {
      var dq = s._dq, gq = s._gq;
      var left = Math.round(((s.budgetVat || 0) - (s.costVat || 0)) * 100) / 100;   // còn dư = ngân sách gồm VAT - đã chi gồm VAT (như cột "Số tiền còn dư" trong Sheet)
      var leftTxt = !s.budgetVat ? '–' : (left < 0 ? '<span class="s-bad">' + n(left) + '</span>' : n(left));
      return { cls: s._cls, cells: [cell(esc(s.name)), cell(money(s.budgetVat)), cell(money(s.cost)), cell(money(s.costVat)), cell(leftTxt), cell(z(dq)), cell(dq ? n(s.cost / dq) : '–'), cell(z(gq)), cell(gq ? n(s.cost / gq) : '–')] };
    });
  }

  function todayBlock(d) {
    var t = d.dataToday; if (!t) return '';
    var base = (d.ts.dataBySource.sources || []).slice();
    (t.sources || []).forEach(function (x) { if (base.indexOf(x) < 0) base.push(x); });
    var keys = ['AK', 'OP', 'NX', 'TD', 'TH', 'THCS'], names = ['MN AK', 'MN OP', 'MN NX', 'MN TĐ', 'Tiểu học', 'THCS'];
    if (t.bySchool.KHAC) { keys.push('KHAC'); names.push('Chưa gán cơ sở'); }
    var tb = sourceTable({ sources: base, bySchool: t.bySchool }, keys, names, 'Toàn hệ thống', null, true);
    var p = String(t.date || '').split('-'), dd = p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '';
    var up = String(d.meta.crmUpdated || ''), upTxt = up ? up.slice(11, 16) + ' ngày ' + up.slice(8, 10) + '/' + up.slice(5, 7) : '';
    return '<h2 class="sec">Data hôm nay ' + esc(dd) + '</h2><div class="card">' + tb.html +
      '<p class="note">Khách tạo mới trên CRM trong ngày, chia theo nguồn như bảng Data theo nguồn ở từng khối' +
      (upTxt ? ', tính đến lần cập nhật CRM lúc ' + esc(upTxt) : '') + '. Quảng cáo = Quảng cáo + Fanpage cơ sở + Fanpage hệ thống.</p>' +
      (t.total ? '' : '<p class="insight">Chưa có data mới trong ngày.</p>') + '</div>';
  }

  /** Biểu đồ cột đôi: thực hiện (đậm) cạnh KPI (nhạt) cho từng cơ sở, kèm vạch tiến độ cần đạt theo ngày. */
  function kpiChart(id, items, label, R, o) {
    o = o || {};   // o.W: bề rộng khung vẽ; o.two: tên cơ sở và % KPI xuống 2 dòng (khi nhiều cột)
    var W = o.W || 560, H = o.H || 270, pb = o.two ? 46 : 30, pt = 34, base = H - pb, g = '';
    var max = Math.max.apply(null, items.map(function (x) { return Math.max(x.v, x.k); })) || 1;
    var bw = W / items.length, w = Math.min(40, bw * 0.3), gap = 6, sc = function (v) { return (base - pt) * v / max; };
    var bar = function (l, v, fill) {
      var h = sc(v), r = Math.min(4, h), t = base - h;
      return h > 0 ? '<path d="M' + l + ' ' + base + 'V' + (t + r) + 'q0 ' + -r + ' ' + r + ' ' + -r + 'h' + (w - 2 * r) + 'q' + r + ' 0 ' + r + ' ' + r + 'V' + base + 'z" fill="' + fill + '"/>' : '';
    };
    items.forEach(function (x, i) {
      var cx = i * bw + bw / 2, l1 = cx - w - gap / 2, l2 = cx + gap / 2;
      var p = x.k ? x.v / x.k : 0, ok = x.k && p >= R;
      g += bar(l1, x.v, '#2d307f') + bar(l2, x.k, '#c9cdea');
      g += '<text x="' + (l1 + w / 2) + '" y="' + (base - sc(x.v) - 6) + '" text-anchor="middle" font-size="13" font-weight="700" fill="#1a1d3a">' + n(x.v) + '</text>';
      if (x.k) g += '<text x="' + (l2 + w / 2) + '" y="' + (base - sc(x.k) - 6) + '" text-anchor="middle" font-size="12" fill="#5b6080">' + n(x.k) + '</text>';
      if (x.k) {   // vạch đỏ: mức cần đạt tới hôm nay = KPI × tỷ lệ ngày đã qua
        var ty = base - sc(x.k * R);
        g += '<line x1="' + (l1 - 4) + '" x2="' + (l1 + w + 4) + '" y1="' + ty + '" y2="' + ty + '" stroke="#d91d2a" stroke-width="2" stroke-dasharray="4 3"/>';
      }
      var pc = x.k ? '<tspan fill="' + (ok ? '#15803d' : '#d91d2a') + '">' + pct(x.v, x.k, 0) + '</tspan>' : '';
      if (o.two) g += '<text x="' + cx + '" y="' + (H - 28) + '" text-anchor="middle" font-size="12.5" font-weight="600" fill="#1a1d3a">' + esc(x.name) + '</text>' +
        (pc ? '<text x="' + cx + '" y="' + (H - 10) + '" text-anchor="middle" font-size="12.5" font-weight="700">' + pc + '</text>' : '');
      else g += '<text x="' + cx + '" y="' + (H - 10) + '" text-anchor="middle" font-size="12.5" font-weight="600" fill="#1a1d3a">' + esc(x.name) + (pc ? ' ' + pc : '') + '</text>';
      g += '<rect class="hit" data-t="' + esc(x.name + ': ' + n(x.v) + '/' + n(x.k) + ' ' + label + (x.k ? ' (' + pct(x.v, x.k) + '), cần đạt hôm nay khoảng ' + n(Math.round(x.k * R)) : '')) +
        '" x="' + i * bw + '" y="0" width="' + bw + '" height="' + H + '" fill="transparent"/>';
    });
    g += '<line x1="0" x2="' + W + '" y1="' + base + '" y2="' + base + '" stroke="#b9bedb"/>';
    return '<div class="chart" id="' + id + '"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + ' so với KPI theo cơ sở">' + g + '</svg><div class="tip"></div></div>';
  }
  function kpiLegend(what, short) {
    return '<div class="lg"><span><i style="background:#2d307f"></i>' + (short ? 'Thực hiện' : what + ' tháng này') + '</span><span><i style="background:#c9cdea"></i>KPI' + (short ? '' : ' tháng') + '</span>' +
      '<span><i class="dash"></i>' + (short ? 'Cần đạt tới hôm nay' : 'Mức cần đạt tới hôm nay') + '</span></div>';
  }

  function renderTS(d, R) {
    var ts = d.ts, m = d.meta;
    var by = {}; ts.schools.forEach(function (s) { by[s.key] = s; });
    var qcOf = function (src, k) { return (src.bySchool[k] || {})['Quảng cáo'] || 0; };
    ts.schools.forEach(function (s) { s._dq = qcOf(ts.dataBySource, s.key); s._gq = qcOf(ts.gdBySource, s.key); });
    var MN = ['AK', 'OP', 'NX', 'TD'];
    var mn = MN.map(function (k) { return by[k]; });
    var mnTot = addRows(mn); mnTot.name = 'Cộng MN'; mnTot._cls = 'tot';
    var mnNames = mn.map(function (s) { return s.name; });
    var lyLabel = 'T' + m.month + '/' + String(m.year - 1).slice(-2);
    var lyNote = '<p class="note">* Cùng kỳ năm ngoái = số thực của cả tháng ' + lyLabel + '. % KPI tô xanh khi bằng hoặc vượt tiến độ thời gian. Data QC = Quảng cáo + Fanpage cơ sở + Fanpage hệ thống.</p>';
    var fc = function (v) { return n(v / R); };
    var h = '';

    // DATA HÔM NAY (trước các khối)
    h += todayBlock(d);

    // I. MẦM NON
    h += '<h2 class="sec">I. Khối mầm non</h2>';
    h += '<div class="card"><h3 class="sub">1. Data, ghi danh, nhập học</h3>' + table(KPI_HEAD, kpiRows(mn.concat([mnTot]), R)) + lyNote +
      '<p class="insight">Data MN đạt <b>' + n(mnTot.data) + '/' + n(mnTot.kpiData) + '</b> (' + pct(mnTot.data, mnTot.kpiData) + ') khi tháng đã qua ' + pct(m.day, m.daysInMonth) +
      '; giữ nhịp này cuối tháng khoảng <b>' + fc(mnTot.data) + '</b> data. Ghi danh <b>' + n(mnTot.gd) + '/' + n(mnTot.kpiGD) + '</b>, nhập học <b>' + n(mnTot.nhapHoc) + '/' + n(mnTot.kpiNH) + '</b>.</p>' +
      '<div class="ch2"><div><h4 class="ch-t">Data tháng này so với KPI</h4>' + kpiLegend('Data') +
      kpiChart('chMnData', mn.map(function (s) { return { name: s.name, v: s.data, k: s.kpiData }; }), 'data', R) + '</div>' +
      '<div><h4 class="ch-t">Ghi danh tháng này so với KPI</h4>' + kpiLegend('Ghi danh') +
      kpiChart('chMnGD', mn.map(function (s) { return { name: s.name, v: s.gd, k: s.kpiGD }; }), 'ghi danh', R) + '</div></div></div>';

    h += '<div class="card"><h3 class="sub">2. Sĩ số và vận hành sau ghi danh</h3>' +
      table(['Cơ sở', 'Sĩ số cuối T' + (m.month === 1 ? 12 : m.month - 1), 'Sĩ số hiện tại', 'Tăng/giảm', 'Đã đóng tiền', 'Bảo lưu', 'Ghi danh chưa đi học', 'Thôi học trong tháng', 'Thăm quan trong tháng'], ssRows(mn.concat([mnTot]))) +
      '<p class="note">Sĩ số gồm cả học sinh bảo lưu.</p></div>';

    var ds = sourceTable(ts.dataBySource, MN, mnNames, 'Cộng MN');
    h += '<div class="card"><h3 class="sub">3. Data theo nguồn</h3>' + ds.html + '<p class="note">Quảng cáo = Quảng cáo + Fanpage cơ sở + Fanpage hệ thống. Ngoặc là tỷ trọng trong tổng data MN.</p></div>';
    var gs = sourceTable(ts.gdBySource, MN, mnNames, 'Cộng MN');
    h += '<div class="card"><h3 class="sub">4. Ghi danh theo nguồn</h3>' + (gs.total ? gs.html : '<p class="muted">Chưa có ghi danh trong tháng.</p>') + '</div>';
    h += '<div class="card"><h3 class="sub">5. Chất lượng data tháng theo trạng thái CRM</h3>' + statusTable(ts.status.bySchool, MN, mnNames, 'Cộng MN') +
      '<p class="note">Đang chăm sóc = Mới + Tiềm năng + Cần theo tiếp + Cần ưu tiên. KNM = không nghe máy. % bị loại = (Sai số + Hết nhu cầu + Không tiềm năng) / Tổng.</p></div>';
    var mnC = { name: 'Cộng MN', _cls: 'tot', cost: mnTot.cost, costVat: mnTot.costVat, budgetVat: mnTot.budgetVat, _dq: sum(mn, function (s) { return s._dq; }), _gq: sum(mn, function (s) { return s._gq; }) };
    h += '<div class="card"><h3 class="sub">6. Chi phí quảng cáo</h3>' +
      table(COST_HEAD, costRows(mn.concat([mnC]))) +
      '<p class="note">Đơn vị VNĐ. Số tiền còn dư = Ngân sách − Chi QC, đều gồm VAT; số đỏ là đã chi vượt ngân sách. Chi phí/1 data và /1 ghi danh tính trên số chưa VAT và data, ghi danh nguồn Quảng cáo (đã gộp fanpage). Chi phí chiến dịch định vị không tính vào đây.</p></div>';

    // II, III. TIỂU HỌC, THCS
    [['TH', 'II. Tiểu học'], ['THCS', 'III. Trung học cơ sở']].forEach(function (x) {
      var s = by[x[0]];
      h += '<h2 class="sec">' + x[1] + '</h2>';
      h += '<div class="card"><h3 class="sub">Chỉ số chính</h3>' + table(KPI_HEAD, kpiRows([s], R).map(function (r) { r.cells[12] = cell('–'); r.cells[13] = cell('–'); return r; })) +
        table(['Cơ sở', 'Sĩ số cuối tháng trước', 'Sĩ số hiện tại', 'Tăng/giảm', 'Đã đóng tiền'], [{
          cells: [cell(esc(s.name)), cell(n(s.ssPrev)), cell(n(s.ssNow)), cell((s.ssNow - s.ssPrev > 0 ? '+' : '') + n(s.ssNow - s.ssPrev)), cell(n(s.paid))]
        }]) +
        '<p class="insight">Data <b>' + n(s.data) + '/' + n(s.kpiData) + '</b> (' + pct(s.data, s.kpiData) + '), cuối tháng ước khoảng <b>' + fc(s.data) + '</b>. Ghi danh <b>' + n(s.gd) + '/' + n(s.kpiGD) + '</b>.</p></div>';
      h += '<div class="card"><h3 class="sub">Chi phí quảng cáo</h3>' + table(COST_HEAD, costRows([s])) +
        '<p class="note">Đơn vị VNĐ. Số tiền còn dư = Ngân sách − Chi QC, đều gồm VAT; số đỏ là đã chi vượt ngân sách. Chi phí/1 data và /1 ghi danh tính trên số chưa VAT.</p></div>';
      if (x[0] === 'TH' && ts.thSources) {
        var t = ts.thSources, inn = t.internal || {};
        var inSum = sum(MN, function (k) { return inn[k]; });
        var all = inSum + (t.outsideL1 || 0) + (t.outsideL25 || 0);
        var rows = MN.map(function (k) { return { cells: [cell('HS MN nội bộ từ ' + esc(by[k].name)), cell(z(inn[k] || 0)), cell(pct(inn[k] || 0, all))] }; });
        rows.push({ cls: 'tot', cells: [cell('Cộng HS MN nội bộ'), cell(n(inSum)), cell(pct(inSum, all))] });
        rows.push({ cells: [cell('HS ngoài ghi danh lớp 1'), cell(z(t.outsideL1)), cell(pct(t.outsideL1, all))] });
        rows.push({ cells: [cell('HS ngoài chuyển ngang lớp 2–5'), cell(z(t.outsideL25)), cell(pct(t.outsideL25, all))] });
        rows.push({ cls: 'tot', cells: [cell('Tổng ghi danh Tiểu học'), cell(n(all)), cell(all ? '100%' : '–')] });
        h += '<div class="card"><h3 class="sub">Chi tiết nguồn ghi danh Tiểu học (năm học 2027–2028, lũy kế)</h3>' + table(['Nguồn', 'Học sinh', 'Tỷ trọng'], rows) +
          '<p class="insight">Học sinh chuyển từ MN nội bộ chiếm <b>' + pct(inSum, all) + '</b>, học sinh ngoài hệ thống <b>' + pct(all - inSum, all) + '</b>.</p></div>';
      }
      var one = [x[0]], nm = [s.name];
      h += '<div class="grid2"><div class="card"><h3 class="sub">Data theo nguồn</h3>' + sourceTable(ts.dataBySource, one, nm).html + '</div>' +
        '<div class="card"><h3 class="sub">Ghi danh theo nguồn</h3>' + (sum(Object.keys(ts.gdBySource.bySchool[x[0]] || {}), function (k) { return ts.gdBySource.bySchool[x[0]][k]; }) ? sourceTable(ts.gdBySource, one, nm).html : '<p class="muted">Chưa có ghi danh trong tháng.</p>') + '</div></div>';
      h += '<div class="card"><h3 class="sub">Trạng thái data tháng</h3>' + statusTable(ts.status.bySchool, one, nm) + '</div>';
    });

    // IV. TỔNG HỢP (cuối cùng)
    var all = ts.schools;
    var sysTot = addRows(all); sysTot.name = 'Toàn hệ thống'; sysTot._cls = 'tot';
    var mnRow = addRows(mn); mnRow.name = 'Riêng mầm non'; mnRow._cls = 'sep';
    var sumRows = all.concat([mnRow, sysTot]).map(function (s) {
      return { cls: s._cls, cells: [cell(esc(s.name)), cell(n(s.data)), cell(n(s.kpiData)), cell(meter(s.data, s.kpiData, R * 100)), cell(fc(s.data)),
        cell(z(s.gd)), cell(n(s.kpiGD)), cell(meter(s.gd, s.kpiGD, R * 100)), cell(z(s.nhapHoc)), cell(n(s.ssNow)), cell((s.ssNow - s.ssPrev > 0 ? '+' : '') + n(s.ssNow - s.ssPrev)), cell(money(s.cost))] };
    });
    h += '<h2 class="sec">IV. Tổng hợp toàn hệ thống</h2><div class="card">' +
      table(['Cơ sở', 'Data', 'KPI', '% KPI', 'Dự báo cuối tháng', 'Ghi danh', 'KPI', '% KPI', 'Nhập học', 'Sĩ số', 'Tăng/giảm sĩ số', 'Chi QC (chưa VAT)'], sumRows) +
      '<p class="insight">Toàn hệ thống: data <b>' + n(sysTot.data) + '/' + n(sysTot.kpiData) + '</b> (' + pct(sysTot.data, sysTot.kpiData) + '), dự báo cuối tháng khoảng <b>' + fc(sysTot.data) +
      '</b>; ghi danh <b>' + n(sysTot.gd) + '/' + n(sysTot.kpiGD) + '</b> (' + pct(sysTot.gd, sysTot.kpiGD) + '); sĩ số <b>' + n(sysTot.ssNow) + '</b> (' + ((sysTot.ssNow - sysTot.ssPrev) > 0 ? '+' : '') + n(sysTot.ssNow - sysTot.ssPrev) +
      ' so với cuối tháng trước); chi quảng cáo tuyển sinh <b>' + money(sysTot.cost) + 'đ</b> chưa VAT.</p>' +
      '<p class="note">Dự báo cuối tháng = số hiện tại / tỷ lệ ngày đã qua. Chi QC là quảng cáo tuyển sinh, không gồm chiến dịch định vị.</p></div>';
    // 3 khối biểu đồ riêng, mỗi khối đứng độc lập để chụp gửi nhóm
    var when = 'Tháng ' + m.month + '/' + m.year + ', tính đến ' + esc(m.reportDate) + ' (đã qua ' + pct(m.day, m.daysInMonth) + ' thời gian tháng)';
    [['chSysData', 'Data tháng này toàn hệ thống', 'Data', 'data', 'data', 'kpiData', ''],
     ['chSysGD', 'Ghi danh tháng này toàn hệ thống', 'Ghi danh', 'ghi danh', 'gd', 'kpiGD', ''],
     ['chSysNH', 'Nhập học tháng này toàn hệ thống', 'Nhập học', 'nhập học', 'nhapHoc', 'kpiNH',
       all.some(function (s) { return !s.kpiNH; }) ? 'Cơ sở không có cột KPI là cơ sở chưa có KPI nhập học trong tháng.' : '']].forEach(function (c) {
      h += '<div class="card ch-card"><h3 class="sub">' + c[1] + ': <b>' + n(sysTot[c[4]]) + '</b>' + (sysTot[c[5]] ? ' / KPI ' + n(sysTot[c[5]]) + ' (' + pct(sysTot[c[4]], sysTot[c[5]]) + ')' : '') + '</h3>' +
        '<p class="ch-when">' + when + '</p>' + kpiLegend(c[2]) +
        kpiChart(c[0], all.map(function (s) { return { name: s.name, v: s[c[4]] || 0, k: s[c[5]] || 0 }; }), c[3], R, { W: 900, H: 300, two: true }) +
        '<p class="note">Cột xanh đậm là số thực hiện, cột nhạt là KPI tháng, vạch đỏ đứt là mức cần đạt tới hôm nay (KPI × tỷ lệ ngày đã qua). % dưới tên cơ sở: xanh là theo kịp tiến độ, đỏ là đang chậm.' + (c[6] ? ' ' + c[6] : '') + '</p></div>';
    });
    $('pane-ts').innerHTML = h;
    buildToc();
    ['chMnData', 'chMnGD', 'chSysData', 'chSysGD', 'chSysNH'].forEach(bindChart);
  }

  /* ---------- Tab 2: Call center ---------- */
  function renderCall(d) {
    var c = d.call, m = d.meta;
    var rows = c.stats.map(function (s) { return { cells: [cell(esc(s.name)), cell(n(s.total)), cell(z(s.ok)), cell(z(s.fail)), cell(meter(s.ok, s.total))] }; });
    rows.push({ cls: 'tot', cells: [cell('Tổng'), cell(n(c.total.total)), cell(n(c.total.ok)), cell(n(c.total.fail)), cell(meter(c.total.ok, c.total.total))] });
    var h = '<h2 class="sec">I. Cuộc gọi tháng ' + m.month + '/' + m.year + ' theo cơ sở</h2><div class="card">' +
      table(['Cơ sở', 'Tổng cuộc gọi', 'Thành công', 'Thất bại', 'Tỷ lệ thành công'], rows) +
      '<p class="note">Theo tổng đài CloudFone, tính từ đầu tháng đến nay.</p></div>';
    // 3 biểu đồ dùng chung một thang đo để so được chiều cao cột với nhau
    var top = Math.max.apply(null, [0].concat(c.stats.map(function (s) { return Number(s.total) || 0; })));
    var charts = [['chCallTotal', 'Tổng cuộc gọi', 'total', 'cuộc gọi', '#2d307f'], ['chCallOk', 'Thành công', 'ok', 'cuộc thành công', '#1f7a4d'], ['chCallFail', 'Thất bại', 'fail', 'cuộc thất bại', '#b4232c']];
    if (c.stats.length) h += '<div class="grid3">' + charts.map(function (x) {
      return '<div class="card"><h3 class="sub">' + x[1] + ': ' + n(c.total[x[2]]) + '</h3>' +
        catChart(x[0], c.stats.map(function (s) { return { name: s.name.replace(/^VP \/.*/, 'VP'), v: Number(s[x[2]]) || 0 }; }), x[3], n, { W: 390, max: top, color: x[4] }) + '</div>';
    }).join('') + '</div><p class="note">VP = VP / chưa phân bổ. Ba biểu đồ dùng chung một thang đo.</p>';
    h += '<h2 class="sec">II. Cuộc gọi tiêu biểu</h2><div class="filters">' +
      '<span class="seg" id="cMonth"><button data-v="this">Tháng này</button><button data-v="prev">Tháng trước</button></span>' +
      '<span class="seg" id="cSort"><button data-v="long">Dài nhất</button><button data-v="new">Mới nhất</button></span>' +
      '<label>Cơ sở <select id="cSchool"><option value="">Tất cả</option>' + d.schools.map(function (s) { return '<option value="' + s.key + '">' + esc(s.name) + '</option>'; }).join('') + '</select></label></div>' +
      '<div id="callList"></div>';
    $('pane-call').innerHTML = h;
    var seg = function (id, key) {
      Array.prototype.forEach.call($(id).querySelectorAll('button'), function (b) {
        b.classList.toggle('on', b.getAttribute('data-v') === state.call[key]);
        b.onclick = function () { state.call[key] = b.getAttribute('data-v'); state.call.show = 10; renderCall(d); };
      });
    };
    charts.forEach(function (x) { bindChart(x[0]); });
    seg('cMonth', 'month'); seg('cSort', 'sort');
    $('cSchool').value = state.call.school;
    $('cSchool').onchange = function () { state.call.school = this.value; state.call.show = 10; renderCallList(d); };
    renderCallList(d);
  }
  function renderCallList(d) {
    var m = d.meta, st = state.call;
    var ym = st.month === 'this' ? m.year + '-' + ('0' + m.month).slice(-2)
      : (m.month === 1 ? (m.year - 1) + '-12' : m.year + '-' + ('0' + (m.month - 1)).slice(-2));
    var list = d.call.calls.filter(function (x) { return x.date.slice(0, 7) === ym && (!st.school || x.schoolKey === st.school); });
    // bỏ trùng theo khách: giữ cuộc dài nhất
    var best = {};
    list.forEach(function (x) { var k = x.phone || x.code || (x.date + x.time); if (!best[k] || x.durSec > best[k].durSec) best[k] = x; });
    list = Object.keys(best).map(function (k) { return best[k]; });
    list.sort(st.sort === 'long' ? function (a, b) { return b.durSec - a.durSec; } : function (a, b) { return (b.date + b.time).localeCompare(a.date + a.time); });
    if (!list.length) { $('callList').innerHTML = '<p class="muted">Chưa có cuộc gọi có tóm tắt trong kỳ này.</p>'; return; }
    var h = '<div class="calls">' + list.slice(0, st.show).map(function (x, i) {
      var dd = x.date.split('-');
      return '<div class="call"><div class="call-h"><span class="tag">' + esc(x.school) + '</span><span>' + dd[2] + '/' + dd[1] + ' ' + esc(x.time) + '</span><span class="dur">' + esc(x.duration) + '</span></div>' +
        '<div class="call-who">' + esc(x.customer || 'Khách chưa có trên CRM') + (x.phone ? ' <span class="muted">· ' + esc(x.phone) + '</span>' : '') + '</div>' +
        '<p>' + esc(x.summary.replace(/^Dưới đây là tóm tắt cuộc gọi:\s*/i, '')) + '</p>' +
        '<div class="call-a">' + (x.link ? '<a href="' + esc(x.link) + '" target="_blank" rel="noopener noreferrer">Nghe ghi âm</a>' : '') +
        (x.transcript ? '<button data-i="' + i + '" class="trBtn">Xem lời thoại</button>' : '') + '</div><div class="tr" hidden></div></div>';
    }).join('') + '</div>';
    if (list.length > st.show) h += '<button class="more" id="callMore">Xem thêm ' + (list.length - st.show) + ' cuộc gọi</button>';
    $('callList').innerHTML = h;
    var shown = list.slice(0, st.show);
    Array.prototype.forEach.call(document.querySelectorAll('.trBtn'), function (b) {
      b.onclick = function () {
        var box = b.parentNode.nextSibling, i = +b.getAttribute('data-i');
        if (box.hidden) { box.textContent = shown[i].transcript; box.hidden = false; b.textContent = 'Ẩn lời thoại'; }
        else { box.hidden = true; b.textContent = 'Xem lời thoại'; }
      };
    });
    if ($('callMore')) $('callMore').onclick = function () { st.show += 10; renderCallList(d); };
  }

  /* ---------- Tab 3: Fanpages ---------- */
  function renderFP(d) {
    var f = d.fp, m = d.meta, R = m.day / m.daysInMonth;
    var schoolPages = f.pages.filter(function (p) { return ['B2F', 'FAPC'].indexOf(p.name) < 0; });
    var other = f.pages.filter(function (p) { return ['B2F', 'FAPC'].indexOf(p.name) >= 0; });
    var row = function (p, cls) {
      return { cls: cls, cells: [cell(esc(p.name)), cell(z(p.posts)), cell(p.kpiPosts ? n(p.kpiPosts) : '–'), cell(p.kpiPosts ? meter(p.posts, p.kpiPosts, R * 100) : '–'),
        cell(n(p.follow)), cell(p.growth > 0 ? '<span class="s-good">+' + n(p.growth) + '</span>' : (p.growth < 0 ? '<span class="s-bad">' + n(p.growth) + '</span>' : '0')),
        cell(p.kpiFollow ? n(p.kpiFollow) : '–'), cell(p.kpiFollow ? meter(p.growth, p.kpiFollow, R * 100) : '–'),
        cell(z(p.interactions)), cell(p.posts ? n(p.interactions / p.posts) : '–'), cell(z(p.reactions)), cell(z(p.comments)), cell(z(p.shares))] };
    };
    var tot = addRows(schoolPages); tot.name = 'Cộng hệ thống trường';
    var rows = schoolPages.map(function (p) { return row(p); }).concat([row(tot, 'tot')]).concat(other.map(function (p, i) { return row(p, i === 0 ? 'sep' : ''); }));
    var top = schoolPages.filter(function (p) { return p.name !== 'Hệ thống TTĐ'; }).slice().sort(function (a, b) { return b.interactions - a.interactions; })[0];
    var h = '<h2 class="sec">Fanpage tháng ' + esc(f.month || (m.month + '/' + m.year)) + '</h2><div class="card">' +
      table(['Fanpage', 'Bài đăng', 'KPI bài', '% KPI bài', 'Follow hiện có', 'Tăng follow', 'KPI follow mới', '% KPI follow', 'Tương tác', 'Tương tác/bài', 'Cảm xúc', 'Bình luận', 'Chia sẻ'], rows) +
      '<p class="note">Cập nhật ' + esc(f.updated) + '. Tăng follow so với cuối tháng trước. Tương tác = cảm xúc + bình luận + chia sẻ.</p>' +
      (top ? '<p class="insight">Trong 6 page cơ sở, <b>' + esc(top.name) + '</b> có tương tác cao nhất tháng (' + n(top.interactions) + '). Tổng bài đăng các page trường: <b>' + n(tot.posts) + '</b>, tăng follow <b>' + (tot.growth > 0 ? '+' : '') + n(tot.growth) + '</b>.</p>' : '') + '</div>';
    // Biểu đồ cột: mỗi chỉ số 1 biểu đồ, thứ tự page giống bảng
    var signed = function (v) { return (v > 0 ? '+' : '') + n(v); };
    var charts = [['chFpPosts', 'Bài đăng', 'posts', 'bài đăng', n], ['chFpGrowth', 'Tăng follow', 'growth', 'follow so với cuối tháng trước', signed],
      ['chFpInter', 'Tổng tương tác', 'interactions', 'tương tác', n], ['chFpFollow', 'Tổng follow hiện có', 'follow', 'follow', n]];
    var pages = schoolPages.concat(other);
    if (pages.length) h += '<div class="grid2">' + charts.map(function (c) {
      return '<div class="card"><h3 class="sub">' + c[1] + '</h3>' +
        catChart(c[0], pages.map(function (p) { return { name: p.name.replace(' TTĐ', ''), v: Number(p[c[2]]) || 0 }; }), c[3], c[4]) + '</div>';
    }).join('') + '</div>';
    $('pane-fp').innerHTML = h;
    charts.forEach(function (c) { bindChart(c[0]); });
  }

  /* ---------- Tab 4: Số lũy kế CRM ---------- */
  var LK_KEYS = ['AK', 'OP', 'NX', 'TD', 'TH', 'THCS', 'KHAC'];
  function lkName(k, d) { var s = d.schools.filter(function (x) { return x.key === k; })[0]; return s ? s.name : 'Khác / chưa gán cơ sở'; }

  function barChart(id, series, label) {
    var keys = Object.keys(series).sort();
    if (!keys.length) return '<p class="muted">Chưa có số liệu.</p>';
    var W = 640, H = 220, pl = 36, pb = 28, pt = 10, pr = 8;
    var max = Math.max.apply(null, keys.map(function (k) { return series[k]; })) || 1;
    var step = Math.pow(10, Math.floor(Math.log10(max))); var nice = Math.ceil(max / step) * step;
    var bw = (W - pl - pr) / keys.length, g = '';
    for (var i = 0; i <= 4; i++) {
      var y = pt + (H - pt - pb) * (1 - i / 4), v = nice * i / 4;
      g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y + '" y2="' + y + '" stroke="#e6e8f3"/><text x="' + (pl - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10" fill="#5b6080">' + n(v) + '</text>';
    }
    keys.forEach(function (k, i) {
      var v = series[k], h = (H - pt - pb) * v / nice, x = pl + i * bw + 2, y = H - pb - h, w = Math.max(2, bw - 4);
      var mm = k.split('-');
      g += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + Math.max(0, h) + '" rx="3" fill="#2d307f"/>';
      g += '<rect class="hit" data-t="' + esc('T' + (+mm[1]) + '/' + mm[0] + ': ' + n(v) + ' ' + label) + '" x="' + (pl + i * bw) + '" y="' + pt + '" width="' + bw + '" height="' + (H - pt - pb) + '" fill="transparent"/>';
      if (i % 3 === 0 || i === keys.length - 1) g += '<text x="' + (x + w / 2) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10" fill="#5b6080">' + (+mm[1]) + '/' + mm[0].slice(2) + '</text>';
    });
    return '<div class="chart" id="' + id + '"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + ' theo tháng">' + g + '</svg><div class="tip"></div></div>';
  }
  function bindChart(id) {
    var el = $(id); if (!el) return;
    var tip = el.querySelector('.tip');
    Array.prototype.forEach.call(el.querySelectorAll('.hit'), function (r) {
      r.addEventListener('mousemove', function (e) {
        var b = el.getBoundingClientRect();
        tip.textContent = r.getAttribute('data-t'); tip.style.display = 'block';
        tip.style.left = (e.clientX - b.left) + 'px'; tip.style.top = (e.clientY - b.top - 8) + 'px';
      });
      r.addEventListener('mouseleave', function () { tip.style.display = 'none'; });
    });
  }
  function seriesFor(obj, school) {
    var o = {};
    Object.keys(obj).forEach(function (ym) { var m = obj[ym]; o[ym] = school ? (m[school] || 0) : sum(Object.keys(m), function (k) { return m[k]; }); });
    return o;
  }

  function renderLK(d) {
    var lk = d.lk, st = state.lk;
    var keys = LK_KEYS.filter(function (k) { return lk.bySchool[k]; });
    var names = keys.map(function (k) { return lkName(k, d); });
    var yrs = lk.years.slice(0, 5), older = lk.years.slice(5);
    var h = '<div class="filters"><label>Năm tạo data <select id="lkYear"><option value="ALL">Tất cả</option>' +
      lk.years.map(function (y) { return '<option value="' + y + '">' + y + '</option>'; }).join('') + '</select></label>' +
      '<label>Cơ sở (biểu đồ, bảng sự kiện) <select id="lkSchool"><option value="">Toàn hệ thống</option>' +
      keys.map(function (k, i) { return '<option value="' + k + '">' + esc(names[i]) + '</option>'; }).join('') + '</select></label></div>';

    // 1. Tổng data theo cơ sở × năm tạo
    var head = ['Cơ sở'].concat(yrs).concat(older.length ? ['Trước ' + yrs[yrs.length - 1]] : []).concat(['Tổng', 'Tỷ trọng']);
    var colTot = {}, rows = keys.map(function (k, i) {
      var cells = [cell(esc(names[i]))];
      yrs.forEach(function (y) { var v = (lk.createdByYear[y] || {})[k] || 0; colTot[y] = (colTot[y] || 0) + v; cells.push(cell(z(v))); });
      if (older.length) { var o = sum(older, function (y) { return (lk.createdByYear[y] || {})[k]; }); colTot._o = (colTot._o || 0) + o; cells.push(cell(z(o))); }
      cells.push(cell('<b>' + n(lk.bySchool[k]) + '</b>')); cells.push(cell(pct(lk.bySchool[k], lk.total)));
      return { cells: cells };
    });
    var tc = [cell('Toàn hệ thống')]; yrs.forEach(function (y) { tc.push(cell(n(colTot[y] || 0))); }); if (older.length) tc.push(cell(n(colTot._o || 0)));
    tc.push(cell(n(lk.total))); tc.push(cell('100%'));
    rows.push({ cls: 'tot', cells: tc });
    h += '<h2 class="sec">I. Tổng data trên CRM theo năm tạo</h2><div class="card">' + table(head, rows) +
      '<p class="insight">CRM hiện có <b>' + n(lk.total) + '</b> khách hàng/data trên toàn hệ thống.</p></div>';

    var yk = st.year, yLabel = yk === 'ALL' ? 'tất cả các năm' : 'data tạo năm ' + yk;
    h += '<h2 class="sec">II. Trạng thái hiện tại (' + esc(yLabel) + ')</h2><div class="card">' + statusTable(lk.status[yk] || {}, keys, names, 'Toàn hệ thống') +
      '<p class="note">Trạng thái là "Mối quan hệ" hiện tại trên CRM, không phải trạng thái tại tháng tạo data.</p></div>';

    var srcObj = { sources: [], bySchool: lk.source[yk] || {} }, tots = {};
    keys.forEach(function (k) { var m = srcObj.bySchool[k] || {}; Object.keys(m).forEach(function (s) { tots[s] = (tots[s] || 0) + m[s]; }); });
    srcObj.sources = Object.keys(tots).sort(function (a, b) { return tots[b] - tots[a]; });
    if (srcObj.sources.indexOf('Quảng cáo') > 0) { srcObj.sources.splice(srcObj.sources.indexOf('Quảng cáo'), 1); srcObj.sources.unshift('Quảng cáo'); }
    h += '<h2 class="sec">III. Nguồn data (' + esc(yLabel) + ')</h2><div class="card">' + sourceTable(srcObj, keys, names, 'Toàn hệ thống').html +
      '<p class="note">Quảng cáo = Quảng cáo + Fanpage cơ sở + Fanpage hệ thống. Ngoặc là tỷ trọng.</p></div>';

    // 4. Ghi danh, nhập học, thôi học theo năm
    var evNames = ['Ghi danh', 'Nhập học', 'Thôi học', 'Ra trường', 'Bong ghi danh'];
    var evYears = {}; evNames.forEach(function (e) { Object.keys(lk.events[e] || {}).forEach(function (y) { evYears[y] = 1; }); });
    var ey = Object.keys(evYears).sort().reverse();
    var pick = function (e, y) { var m = (lk.events[e] || {})[y] || {}; return st.school ? (m[st.school] || 0) : sum(Object.keys(m), function (k) { return m[k]; }); };
    var evRows = ey.map(function (y) { return { cells: [cell(y)].concat(evNames.map(function (e) { return cell(z(pick(e, y))); })) }; });
    evRows.push({ cls: 'tot', cells: [cell('Cộng')].concat(evNames.map(function (e) { return cell(n(sum(ey, function (y) { return pick(e, y); }))); })) });
    var sName = st.school ? lkName(st.school, d) : 'toàn hệ thống';
    h += '<h2 class="sec">IV. Ghi danh, nhập học, thôi học theo năm (' + esc(sName) + ')</h2><div class="card">' + table(['Năm'].concat(evNames), evRows) +
      '<p class="note">Tính theo năm phát sinh sự kiện ghi trên CRM. Học sinh nhập trước khi dùng CRM có thể chưa đủ ngày ghi danh, nhập học.</p></div>';

    h += '<h2 class="sec">V. Diễn biến 24 tháng (' + esc(sName) + ')</h2><div class="grid2"><div class="card"><h3 class="sub">Data mới theo tháng</h3>' +
      barChart('chData', seriesFor(lk.monthly, st.school), 'data') + '</div><div class="card"><h3 class="sub">Ghi danh theo tháng</h3>' +
      barChart('chGD', seriesFor(lk.monthlyGD, st.school), 'ghi danh') + '</div></div>';

    $('pane-lk').innerHTML = h;
    $('lkYear').value = st.year; $('lkSchool').value = st.school;
    $('lkYear').onchange = function () { st.year = this.value; renderLK(d); };
    $('lkSchool').onchange = function () { st.school = this.value; renderLK(d); };
    bindChart('chData'); bindChart('chGD');
  }


  /* ---------- Tab: Chiến dịch 90 ngày ---------- */
  /** Biểu đồ cột theo hạng mục (1 chỉ số): items = [{name, v}], fmt = cách ghi số trên cột. Số âm vẽ cột đỏ xuống dưới vạch 0.
   *  opt (không bắt buộc): W = bề rộng khung vẽ, max = mốc cao nhất dùng chung giữa các biểu đồ, color = màu cột. */
  function catChart(id, items, label, fmt, opt) {
    opt = opt || {};
    var vals = items.map(function (x) { return x.v; }), max = Math.max.apply(null, [opt.max || 0].concat(vals)), min = Math.min.apply(null, [0].concat(vals));
    var W = opt.W || 560, H = 260, pb = min < 0 ? 50 : 30, pt = 26, k = (H - pb - pt) / ((max - min) || 1);   // có số âm: chừa chỗ ghi số dưới cột
    var bw = W / items.length, w = Math.min(48, bw * 0.62), base = pt + max * k || H - pb, g = '';
    items.forEach(function (x, i) {
      var h = Math.abs(x.v) * k, neg = x.v < 0, cx = i * bw + bw / 2, r = Math.min(4, h), l = cx - w / 2, t = neg ? base + h : base - h, q = neg ? -r : r;
      g += '<path d="M' + l + ' ' + base + 'V' + (t + q) + 'q0 ' + -q + ' ' + r + ' ' + -q + 'h' + (w - 2 * r) + 'q' + r + ' 0 ' + r + ' ' + q + 'V' + base + 'z" fill="' + (neg ? '#b4232c' : opt.color || '#2d307f') + '"/>' +
        '<text x="' + cx + '" y="' + (neg ? t + 16 : t - 7) + '" text-anchor="middle" font-size="13" font-weight="700" fill="#1a1d3a">' + fmt(x.v) + '</text>' +
        '<text x="' + cx + '" y="' + (H - 10) + '" text-anchor="middle" font-size="12" fill="#5b6080">' + esc(x.name) + '</text>' +
        '<rect class="hit" data-t="' + esc(x.name + ': ' + fmt(x.v) + ' ' + label) + '" x="' + i * bw + '" y="0" width="' + bw + '" height="' + H + '" fill="transparent"/>';
    });
    g += '<line x1="0" x2="' + W + '" y1="' + base + '" y2="' + base + '" stroke="#b9bedb"/>';
    return '<div class="chart" id="' + id + '"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + ' theo đơn vị">' + g + '</svg><div class="tip"></div></div>';
  }
  function dmy(s) { var p = String(s || '').split('/'); return p.length === 3 ? Date.UTC(+p[2], p[1] - 1, +p[0]) : NaN; }
  function renderC90(d) {
    var c = d.c90, h = '<h2 class="sec">Chiến dịch 90 ngày</h2>';
    if (!c || !c.units.length) {
      $('pane-c90').innerHTML = h + '<div class="card"><p class="muted">Chưa đọc được số liệu chiến dịch. Bấm "Làm mới" để đọc lại từ Sheet.</p></div>';
      return;
    }
    var f1 = function (v) { return v.toFixed(1).replace('.', ','); };
    var ratio = function (u) { return u.staff ? u.posts / u.staff : 0; };
    var tot = { name: 'Toàn hệ thống', posts: sum(c.units, function (u) { return u.posts; }), staff: sum(c.units, function (u) { return u.staff; }) };
    var a = dmy(c.from), b = dmy(c.to), now = dmy(d.meta.reportDate), all = (b - a) / 864e5 + 1, past = Math.max(0, Math.min(all, (now - a) / 864e5 + 1));
    h += '<p class="meta">Bài truyền thông của CBGVNV từ <b>' + esc(c.from) + '</b> đến <b>' + esc(c.to) + '</b>' +
      (all > 0 ? ' · đã qua <b>' + n(past) + '/' + n(all) + '</b> ngày' : '') + (c.updated ? ' · cập nhật ' + esc(c.updated) : '') + '</p>';
    if (c.error) h += '<div class="card"><p class="s-bad">Một số ô trong Sheet đang báo lỗi, số liệu dưới đây có thể chưa đủ.</p></div>';
    h += '<div class="card"><h3 class="sub">1. Kết quả theo đơn vị</h3>' +
      table(['Đơn vị', 'Số bài viết', 'Tỷ trọng', 'Số người đăng bài', 'Số bài/người'], c.units.concat([tot]).map(function (u) {
        return { cls: u === tot ? 'tot' : '', cells: [cell(esc(u.name)), cell(z(u.posts)), cell(pct(u.posts, tot.posts)), cell(z(u.staff)), cell(u.staff ? f1(ratio(u)) : '–')] };
      })) + '<p class="note">Số người đăng bài đếm theo tên ghi trong Sheet; một người ghi tên nhiều kiểu sẽ bị đếm nhiều lần.</p></div>';
    h += '<div class="grid2"><div class="card"><h3 class="sub">2. Số bài viết theo đơn vị</h3>' +
      catChart('chC90a', c.units.map(function (u) { return { name: u.name, v: u.posts }; }), 'bài viết', n) +
      '</div><div class="card"><h3 class="sub">3. Số bài/người theo đơn vị</h3>' +
      catChart('chC90b', c.units.map(function (u) { return { name: u.name, v: ratio(u) }; }), 'bài/người', f1) + '</div></div>';
    if (c.top.length) h += '<div class="card"><h3 class="sub">4. Cá nhân nhiều bài nhất của các đơn vị</h3>' +
      table(['Họ tên', 'Đơn vị', 'Số bài viết'], c.top.map(function (t) { return { cells: [cell(esc(t.name)), cell(esc(t.unit)), cell(n(t.posts))] }; })) +
      '<p class="note">Mỗi đơn vị lấy 1 người nhiều bài nhất, hiển thị ' + c.top.length + ' người cao nhất.</p></div>';
    $('pane-c90').innerHTML = h;
    bindChart('chC90a'); bindChart('chC90b');
  }

  /* ---------- Tab: FAPC (mỗi trại 1 hàng, máy chủ tự nhận sheet trại mới) ---------- */
  function renderFAPC(d) {
    var f = d.fapc, m = d.meta, h = '<h2 class="sec">FAPC – Data theo sản phẩm trại</h2>';
    if (!f || !f.products.length) {
      $('pane-fapc').innerHTML = h + '<div class="card"><p class="muted">Chưa đọc được số liệu FAPC. Bấm "Làm mới" để đọc lại từ Sheet.</p></div>' + fapcSpendHtml(d);
      return;
    }
    var pos = function (v) { return cell(z(v), v > 0 ? 'pos' : ''); };
    var row = function (p, cls) { return { cls: cls, cells: [cell(esc(p.name)), pos(p.today), cell(z(p.month)), cell('<b>' + n(p.total) + '</b>')] }; };
    var rows = f.products.map(function (p) { return row(p); }), tot = addRows(f.products);
    tot.name = 'Tổng FAPC';
    if (f.products.length > 1) rows.push(row(tot, 'tot'));
    $('pane-fapc').innerHTML = h + '<div class="card">' +
      table(['Sản phẩm trại', 'Data hôm nay<br>' + esc(m.reportDate), 'Data tháng này<br>' + m.month + '/' + m.year, 'Tổng lũy kế'], rows) +
      '<p class="note">Mỗi dòng đăng ký trong sheet của trại (file Database CRM FAPC) tính là 1 data' +
      (state.builtAt ? ', đọc lúc ' + hhmm(state.builtAt) : '') + '.' +
      (tot.noDate ? ' Có ' + n(tot.noDate) + ' data chưa ghi thời gian, chỉ tính vào lũy kế.' : '') + '</p></div>' + fapcSpendHtml(d);
  }
  /** Bảng chi phí quảng cáo Meta theo sản phẩm (VNĐ). */
  function fapcSpendHtml(d) {
    var s = d.fapcSpend, m = d.meta, h = '<h2 class="sec">FAPC – Chi phí quảng cáo theo sản phẩm</h2><div class="card">';
    if (!s) return h + '<p class="muted">Chưa có số liệu chi phí quảng cáo.</p></div>';
    var iso = function (x) { return x.slice(0, 10).split('-').reverse().join('/'); };
    var vnd = function (v) { return v ? n(v) + ' đ' : '–'; };
    var row = function (p, cls) { return { cls: cls, cells: [cell(esc(p.name)), cell(vnd(p.month)), cell('<b>' + vnd(p.total) + '</b>')] }; };
    var rows = s.products.map(function (p) { return row(p); });
    if (rows.length > 1) rows.push(row({ name: 'Tổng FAPC', month: sum(s.products, function (p) { return p.month; }), total: sum(s.products, function (p) { return p.total; }) }, 'tot'));
    return h + table(['Sản phẩm trại', 'Chi phí tháng này<br>' + m.month + '/' + m.year, 'Lũy kế từ ' + esc(iso(s.since)) + '<br>đến nay'], rows) +
      '<p class="note">Chi tiêu quảng cáo Meta (VNĐ), tính theo tên sản phẩm có trong tên chiến dịch, cập nhật lúc ' +
      esc(s.updated.slice(11) + ' ' + iso(s.updated)) + '.</p></div>';
  }

  /* ---------- Tab: Tài liệu ---------- */
  var DOC_KIND = { drive: 'Google Drive', onedrive: 'OneDrive', sheet: 'Google Sheets', doc: 'Google Docs', slide: 'Google Slides',
    form: 'Google Forms', video: 'YouTube', canva: 'Canva', web: 'Trang web' };
  var FOLDER_SVG = '<svg class="fd-ic" viewBox="0 0 48 40" aria-hidden="true"><path d="M4 6a4 4 0 0 1 4-4h11l5 5h16a4 4 0 0 1 4 4v3H4z" fill="#e0b400"/>' +
    '<path d="M2 14a3 3 0 0 1 3-3h38a3 3 0 0 1 3 3l-2 20a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#f7d107"/></svg>';
  function safeUrl(u) { return /^https?:\/\//i.test(String(u || '')) ? String(u) : '#'; }
  function docCard(it) {
    return '<a class="doc" href="' + esc(safeUrl(it.url)) + '" target="_blank" rel="noopener noreferrer">' + FOLDER_SVG +
      '<span class="doc-t"><b>' + esc(it.name) + '</b><small>' + esc(DOC_KIND[it.kind] || 'Liên kết') +
      (it.note ? ' · ' + esc(it.note) : '') + '</small></span></a>';
  }
  function docMatch(it, q) { return !q || (it.name + ' ' + (it.note || '')).toLowerCase().indexOf(q) >= 0; }
  function docFolder(f, q, depth) {
    var items = f.items.filter(function (it) { return docMatch(it, q) || (f.name.toLowerCase().indexOf(q) >= 0 && q); });
    var subs = f.folders.map(function (x) { return docFolder(x, q, depth + 1); }).filter(Boolean);
    if (!items.length && !subs.length) return '';
    var n = items.length + subs.reduce(function (a, x) { return a + x.n; }, 0);
    var html = '<details class="fd" open><summary>' + FOLDER_SVG + '<span>' + esc(f.name) + '</span><em>' + n + ' mục</em></summary>' +
      '<div class="fd-in">' + (items.length ? '<div class="doc-grid">' + items.map(docCard).join('') + '</div>' : '') +
      subs.map(function (x) { return x.h; }).join('') + '</div></details>';
    return depth ? { h: html, n: n } : html;
  }
  function renderDocs(d) {
    var docs = d.docs || { folders: [], items: [], total: 0 };
    var st = state.docQ || '';
    var h = '<h2 class="sec">Tài liệu tuyển sinh</h2>' +
      '<div class="doc-bar"><input id="docQ" type="search" placeholder="Tìm tài liệu…" value="' + esc(st) + '">' +
      '<span class="muted">' + docs.total + ' tài liệu · tự cập nhật từ danh sách tài liệu của phòng Marketing</span></div><div id="docList"></div>';
    $('pane-docs').innerHTML = h;
    function draw() {
      var q = (state.docQ || '').trim().toLowerCase();
      var root = { name: '', items: docs.items || [], folders: docs.folders || [] };
      var out = '';
      if (root.items.length) {
        var top = root.items.filter(function (it) { return docMatch(it, q); });
        if (top.length) out += '<div class="doc-grid">' + top.map(docCard).join('') + '</div>';
      }
      root.folders.forEach(function (f) { var x = docFolder(f, q, 1); if (x) out += x.h; });
      $('docList').innerHTML = out || '<p class="muted">' + (docs.total ? 'Không có tài liệu khớp từ khóa.' : 'Chưa có tài liệu nào.') + '</p>';
    }
    $('docQ').oninput = function () { state.docQ = this.value; draw(); };
    draw();
  }

  /* ---------------- khởi động ---------------- */
  function boot() {
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) { b.onclick = function () { switchTab(b.getAttribute('data-tab')); window.scrollTo(0, 0); }; });
    $('btnLogout').onclick = function () { logout(false); };
    $('tocBtn').onclick = function () { setTocOpen(!$('toc').classList.contains('open')); };
    $('btnRefresh').onclick = function () { loadData(true); };
    var h = (location.hash || '').replace('#', ''); if (['ts', 'call', 'fp', 'lk', 'c90', 'fapc', 'docs'].indexOf(h) >= 0) state.tab = h;
    if (!API || /APPS_SCRIPT/.test(API)) { show('login', true); setMsg('Trang chưa được nối với máy chủ số liệu.'); return; }
    try { state.session = localStorage.getItem(SKEY); } catch (e) { }
    show('login', !state.session);
    fetch(API + '?action=config').then(function (r) { return r.json(); }).then(function (cfg) {
      state.cfg = cfg; $('domainTxt').textContent = (cfg.domains || 'tanthoidai.edu.vn').split(',').join(', ');
      initGoogle(cfg); initMicrosoft(cfg);
    }).catch(function () { setMsg('Chưa kết nối được máy chủ số liệu.'); });
    if (state.session) loadData(false);
  }
  if (window.__TTD_TEST__) window.__TTD_TEST__({ state: state, render: render, switchTab: switchTab });
  boot();
})();

(function () {
  'use strict';
  const C = window.Core, $ = (s) => document.querySelector(s);
  const KEY = { data: 'nao.data', cfg: 'nao.cfg', token: 'nao.token', base: 'nao.base', meta: 'nao.meta' };
  const PRICING = { free: 'Miễn phí', freemium: 'Miễn phí + trả phí', paid: 'Trả phí', unknown: 'Chưa rõ' };
  let data, meta = {}, ready = false, syncing = false, compare = new Set(), query = '', tag = '';

  /* Dựng DOM bằng textContent, không dùng innerHTML để tránh chèn mã độc */
  function h(tag_, attrs, ...kids) {
    const el = document.createElement(tag_);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else if (v !== false && v != null) el.setAttribute(k, v);
    });
    kids.flat().forEach((c) => { if (c != null && c !== false) el.append(c.nodeType ? c : String(c)); });
    return el;
  }
  const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const jset = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const getToken = () => { try { return sessionStorage.getItem(KEY.token) || localStorage.getItem(KEY.token) || ''; } catch (e) { return ''; } };
  const fmt = (d) => d && d !== C.SEED_TS ? new Date(d).toLocaleString('vi-VN') : '—';

  function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.className = bad ? 'show bad' : 'show'; clearTimeout(t.timer); t.timer = setTimeout(() => { t.className = ''; }, 6000); }
  function save(next, logText) {
    if (logText) next.log.unshift({ id: C.uid('log'), at: C.now(), text: logText });
    next.log = next.log.slice(0, C.LOG_MAX);
    try { jset(KEY.data, next); } catch (e) { toast('Không lưu được: bộ nhớ trình duyệt đầy hoặc bị chặn. Hãy xuất JSON ngay.', true); data = next; return false; }
    data = next; return true;
  }
  const clone = () => JSON.parse(JSON.stringify(data));

  function ask(title, message, okText) {
    return new Promise((res) => {
      const d = h('dialog', { class: 'confirm' }, h('h3', null, title), h('p', null, message),
        h('div', { class: 'row end' }, h('button', { onclick: () => d.close('') }, 'Hủy'), h('button', { class: 'danger', onclick: () => d.close('ok') }, okText || 'Đồng ý')));
      d.addEventListener('close', () => { d.remove(); res(d.returnValue === 'ok'); });
      document.body.append(d); d.showModal();
    });
  }
  function download(name, text, type) {
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function backup(prefix) {
    download((prefix || 'nao-backup') + '-' + C.now().replace(/[:.]/g, '-') + '.json', JSON.stringify(data, null, 2), 'application/json');
    meta.lastBackup = C.now(); jset(KEY.meta, meta);
  }

  /* ---------- Biểu mẫu ---------- */
  function form(title, fields, values, onSave) {
    const inputs = {};
    const body = fields.map(([key, label, type, opts]) => {
      let el;
      if (type === 'area') el = h('textarea', { rows: key === 'content' ? 8 : 2 });
      else if (type === 'select') el = h('select', null, Object.entries(opts).map(([v, t]) => h('option', { value: v }, t)));
      else if (type === 'links') el = h('select', { multiple: true, size: 6 }, opts.map(([v, t]) => h('option', { value: v, selected: (values[key] || []).includes(v) }, t)));
      else el = h('input', { type: type || 'text' });
      el.name = key;
      if (type !== 'links') el.value = Array.isArray(values[key]) ? values[key].join(', ') : (values[key] || (type === 'select' ? Object.keys(opts)[0] : ''));
      inputs[key] = el;
      return h('label', null, label, el);
    });
    const d = h('dialog', { class: 'editor' });
    d.append(h('form', { onsubmit: async (e) => {
      e.preventDefault();
      const out = Object.assign({}, values);
      fields.forEach(([key, , type]) => { out[key] = type === 'links' ? [...inputs[key].selectedOptions].map((o) => o.value) : inputs[key].value.trim(); });
      if (await onSave(out)) d.close();
    } }, h('h3', null, title), body, h('div', { class: 'row end' }, h('button', { type: 'button', onclick: () => d.close() }, 'Hủy'), h('button', { class: 'primary', type: 'submit' }, 'Lưu'))));
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }

  async function upsert(kind, values) {
    const rec = C.cleanRecord(kind, Object.assign({}, values, { updatedAt: C.now() }));
    const name = kind === 'ai' ? rec.name : rec.title;
    if (!name) { toast(kind === 'ai' ? 'Nhập tên AI.' : 'Nhập tiêu đề.', true); return false; }
    if (C.hasSecret(rec)) { toast('Nội dung có chuỗi giống token/API key. Không lưu để tránh lộ lên GitHub.', true); return false; }
    if (kind === 'ai' && values.website && !rec.website) { toast('Website phải bắt đầu bằng http:// hoặc https://', true); return false; }
    const dup = kind === 'ai' ? data.ai.filter((a) => a.id !== rec.id && C.norm(a.name) === C.norm(rec.name)) : C.duplicates(data.knowledge, rec);
    if (dup.length && !(await ask('Có thể bị trùng', 'Giống với: ' + dup.map((d) => '"' + (d.title || d.name) + '"').join(', ') + '. Vẫn lưu?', 'Vẫn lưu'))) return false;
    const next = clone(), i = next[kind].findIndex((r) => r.id === rec.id);
    if (i >= 0) next[kind][i] = rec; else next[kind].unshift(rec);
    if (save(next, (i >= 0 ? 'Sửa ' : 'Thêm ') + (kind === 'ai' ? 'AI: ' : 'tri thức: ') + name)) toast('Đã lưu trên máy này.');
    render(); return true;
  }
  async function remove(kind, rec) {
    const name = rec.name || rec.title;
    if (!(await ask('Xóa "' + name + '"?', 'Mục này sẽ bị xóa trên máy này và trên GitHub ở lần đồng bộ sau.', 'Xóa'))) return;
    const next = clone(); next[kind] = next[kind].filter((r) => r.id !== rec.id); next.deleted[rec.id] = C.now();
    if (kind === 'knowledge') next.knowledge.forEach((k) => { if (k.related_ids.includes(rec.id)) { k.related_ids = k.related_ids.filter((x) => x !== rec.id); k.updatedAt = C.now(); } });
    save(next, 'Xóa: ' + name);
    if (location.hash === '#k/' + rec.id) location.hash = '#knowledge'; else render();
  }

  const editAI = (rec) => form(rec ? 'Sửa AI' : 'Thêm AI', [
    ['name','Tên *'],['provider','Nhà cung cấp'],['website','Website chính thức','url'],['pricing','Mô hình phí','select',PRICING],
    ['features','Chức năng','area'],['strengths','Điểm mạnh','area'],['weaknesses','Điểm yếu','area'],['limits','Giới hạn','area'],
    ['api','API / tích hợp','area'],['status','Trạng thái (đang dùng, thử nghiệm...)'],['source','Nguồn kiểm chứng'],['verifiedAt','Ngày kiểm chứng','date']
  ], rec || {}, (v) => upsert('ai', v));
  const editK = (rec) => form(rec ? 'Sửa tri thức' : 'Thêm tri thức', [
    ['title','Tiêu đề *'],['content','Nội dung','area'],['source','Nguồn'],['tags','Thẻ (cách nhau bằng dấu phẩy)'],
    ['related_ids','Liên kết tới (PC: giữ Ctrl để chọn nhiều)','links', data.knowledge.filter((k) => !rec || k.id !== rec.id).map((k) => [k.id, k.title])]
  ], rec || {}, (v) => upsert('knowledge', v));

  /* ---------- Trang ---------- */
  const card = (n, label, warn) => h('div', { class: 'card stat' + (warn ? ' warn' : '') }, h('b', null, n), h('span', null, label));
  const chip = (t, fn) => h('button', { class: 'chip', onclick: fn }, t);
  const line = (label, v) => v ? h('p', null, h('strong', null, label + ': '), v) : null;

  function dashboard() {
    const days = meta.lastBackup ? Math.floor((Date.now() - Date.parse(meta.lastBackup)) / 864e5) : null;
    const todo = [];
    if (days === null) todo.push('Chưa có bản sao lưu nào về máy.'); else if (days >= 7) todo.push('Đã ' + days + ' ngày chưa sao lưu.');
    if (!getToken()) todo.push('Chưa kết nối GitHub: dữ liệu mới chỉ nằm trong trình duyệt này.');
    const unverified = data.ai.filter((a) => !a.verifiedAt).length;
    if (unverified) todo.push(unverified + ' AI chưa kiểm chứng thông tin.');
    const conflicts = [...data.ai, ...data.knowledge].filter((r) => (r.name || r.title).startsWith('[Bản xung đột]')).length;
    if (conflicts) todo.push(conflicts + ' bản xung đột cần xem và xóa bớt.');
    return [h('h2', null, 'Tổng quan'),
      h('div', { class: 'grid stats' }, card(data.ai.length, 'AI đang quản lý'), card(data.knowledge.length, 'Tri thức'),
        card(data.knowledge.reduce((s, k) => s + k.related_ids.length, 0), 'Liên kết'), card(days === null ? 'Chưa' : days + ' ngày', 'Từ lần sao lưu', days === null || days >= 7)),
      h('p', { class: 'muted' }, 'Đồng bộ lần cuối: ' + fmt(meta.lastSync) + ' · Phiên bản ' + C.VERSION + ' · Dữ liệu ' + Math.round(JSON.stringify(data).length / 1024) + ' KB'),
      h('div', { class: 'card' }, h('h3', null, 'Việc cần xử lý'), todo.length ? h('ul', null, todo.map((t) => h('li', null, t))) : h('p', null, 'Không có.')),
      h('div', { class: 'card' }, h('h3', null, 'Hoạt động gần đây'), data.log.length ? h('ul', null, data.log.slice(0, 15).map((l) => h('li', null, fmt(l.at) + ' — ' + l.text))) : h('p', null, 'Chưa có.'))];
  }

  function searchBox(refill) {
    return h('input', { type: 'search', placeholder: 'Tìm (gõ không dấu cũng được)...', value: query, 'aria-label': 'Tìm kiếm', oninput: (e) => { query = e.target.value; refill(); } });
  }

  function aiPage() {
    const box = h('div', { class: 'grid' }), cmp = h('div');
    const drawCompare = () => {
      const rows = data.ai.filter((a) => compare.has(a.id));
      cmp.replaceChildren(rows.length < 2 ? h('p', { class: 'muted' }, 'Đánh dấu từ 2 AI trở lên để so sánh.') : h('div', { class: 'card scroll' }, h('table', null,
        h('tr', null, h('th'), rows.map((a) => h('th', null, a.name))),
        [['provider','Nhà cung cấp'],['pricing','Phí'],['features','Chức năng'],['strengths','Điểm mạnh'],['weaknesses','Điểm yếu'],['limits','Giới hạn'],['api','API'],['verifiedAt','Kiểm chứng']]
          .map(([k, label]) => h('tr', null, h('th', null, label), rows.map((a) => h('td', null, k === 'pricing' ? PRICING[a[k]] : (a[k] || '—'))))))));
    };
    const fill = () => box.replaceChildren(...C.search(data.ai, query).map((a) => h('article', { class: 'card' },
      h('h3', null, a.name), h('p', { class: 'muted' }, a.provider + ' · ' + PRICING[a.pricing] + (a.verifiedAt ? ' · kiểm chứng ' + a.verifiedAt : ' · CHƯA kiểm chứng')),
      line('Chức năng', a.features), line('Mạnh', a.strengths), line('Yếu', a.weaknesses), line('Giới hạn', a.limits), line('API', a.api), line('Trạng thái', a.status), line('Nguồn', a.source),
      a.website ? h('p', null, h('a', { href: a.website, target: '_blank', rel: 'noopener noreferrer' }, 'Website chính thức')) : null,
      h('div', { class: 'row' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: compare.has(a.id), onchange: (e) => { compare[e.target.checked ? 'add' : 'delete'](a.id); drawCompare(); } }), 'So sánh'),
        h('button', { onclick: () => editAI(a) }, 'Sửa'), h('button', { class: 'danger', onclick: () => remove('ai', a) }, 'Xóa')))));
    fill(); drawCompare();
    return [h('div', { class: 'row between' }, h('h2', null, 'Danh bạ AI'), h('button', { class: 'primary', onclick: () => editAI() }, '+ Thêm AI')), searchBox(fill), cmp, box];
  }

  function knowledgePage() {
    const box = h('div', { class: 'grid' });
    const tags = [...new Set(data.knowledge.flatMap((k) => k.tags))].sort((a, b) => a.localeCompare(b, 'vi'));
    if (tag && !tags.includes(tag)) tag = '';
    const fill = () => {
      const rows = C.search(data.knowledge, query).filter((k) => !tag || k.tags.includes(tag));
      box.replaceChildren(...(rows.length ? rows.map((k) => h('a', { class: 'card link', href: '#k/' + k.id }, h('h3', null, k.title),
        h('p', null, k.content.slice(0, 160) + (k.content.length > 160 ? '…' : '')), h('p', { class: 'muted' }, k.tags.map((t) => '#' + t).join(' ')))) : [h('p', { class: 'muted' }, 'Không có kết quả.')]));
    };
    fill();
    return [h('div', { class: 'row between' }, h('h2', null, 'Kho tri thức'), h('button', { class: 'primary', onclick: () => editK() }, '+ Thêm tri thức')), searchBox(fill),
      h('div', { class: 'row' }, ['', ...tags].map((t) => h('button', { class: 'chip' + (t === tag ? ' on' : ''), onclick: () => { tag = t; render(); } }, t ? '#' + t : 'Tất cả'))), box];
  }

  function detail(id) {
    const k = data.knowledge.find((x) => x.id === id);
    if (!k) return [h('p', null, 'Không tìm thấy (có thể đã bị xóa).'), h('a', { href: '#knowledge' }, '← Kho tri thức')];
    const linked = data.knowledge.filter((x) => x.id !== id && (k.related_ids.includes(x.id) || x.related_ids.includes(id)));
    return [h('a', { href: '#knowledge' }, '← Kho tri thức'), h('article', { class: 'card' }, h('h2', null, k.title),
      h('pre', null, k.content), line('Nguồn', k.source), h('p', { class: 'muted' }, 'Tạo: ' + fmt(k.createdAt) + ' · Cập nhật: ' + fmt(k.updatedAt)),
      h('div', { class: 'row' }, k.tags.map((t) => chip('#' + t, () => { tag = t; query = ''; location.hash = '#knowledge'; }))),
      h('h3', null, 'Liên kết'), linked.length ? h('ul', { class: 'links' }, linked.map((x) => h('li', null, h('a', { href: '#k/' + x.id }, x.title)))) : h('p', { class: 'muted' }, 'Chưa có liên kết.'),
      h('div', { class: 'row' }, h('button', { onclick: () => editK(k) }, 'Sửa'), h('button', { class: 'danger', onclick: () => remove('knowledge', k) }, 'Xóa')))];
  }

  async function importFile(file) {
    try {
      if (file.size > 5e6) throw new Error('File lớn hơn 5 MB.');
      const text = await file.text(), next = clone(); let records;
      if (/\.json$/i.test(file.name)) {
        const obj = JSON.parse(text);
        if (obj && obj.schema === 'nao-brain') {
          const inc = C.normalize(obj);
          if (!(await ask('Gộp file sao lưu?', 'File có ' + inc.ai.length + ' AI, ' + inc.knowledge.length + ' tri thức. Mục cùng ID nhưng khác nội dung sẽ được giữ cả hai.', 'Gộp'))) return;
          /* Người dùng chủ động nhập: hồi sinh cả mục đã xóa */
          [...inc.ai, ...inc.knowledge].forEach((r) => { if (next.deleted[r.id]) { delete next.deleted[r.id]; r.updatedAt = C.now(); } });
          inc.deleted = {};
          const m = C.merge(next, inc); save(m.data, 'Gộp từ ' + file.name); toast('Đã gộp. Xung đột: ' + m.conflicts); render(); return;
        }
        records = C.fromLegacyJson(obj, file.name);
      } else records = C.fromMarkdown(text, file.name);
      if (!records.length) throw new Error('Không đọc được ghi chú nào.');
      const clean = records.filter((r) => !C.hasSecret(r)), secrets = records.length - clean.length;
      if (!(await ask('Nhập ' + clean.length + ' ghi chú?', 'Ví dụ: ' + clean.slice(0, 3).map((r) => r.title).join(' | ') + (secrets ? '. Bỏ ' + secrets + ' ghi chú chứa token/key.' : ''), 'Nhập'))) return;
      const r = C.addImported(next, clean); save(next, 'Nhập ' + r.added + ' ghi chú từ ' + file.name); toast('Đã nhập ' + r.added + ', bỏ qua ' + r.skipped + ' bản trùng.' + (r.changed ? ' ' + r.changed + ' mục khác nội dung cũ, gắn nhãn [Bản mới].' : '')); render();
    } catch (e) { toast('Lỗi nhập: ' + e.message, true); }
  }
  async function restoreFile(file) {
    try {
      const obj = JSON.parse(await file.text()), inc = C.normalize(obj);
      if (!(await ask('Khôi phục và GHI ĐÈ?', 'Dữ liệu hiện tại sẽ bị thay bằng ' + inc.ai.length + ' AI, ' + inc.knowledge.length + ' tri thức. Một bản sao lưu hiện trạng sẽ được tải về trước.', 'Ghi đè'))) return;
      if (C.hasSecret(inc)) throw new Error('File chứa chuỗi giống token/API key.');
      backup('nao-truoc-khoi-phuc'); const next = C.restore(data, obj); save(next, 'Khôi phục từ ' + file.name); toast('Đã khôi phục.'); render();
    } catch (e) { toast('Lỗi khôi phục: ' + e.message, true); }
  }
  async function organizeNotes() {
    const next = clone(), s = C.organize(next);
    if (!s.roots && !s.linked && !s.merged) { toast('Ghi chú đã gọn, không có gì để gom.'); return; }
    if (!(await ask('Gom & dọn ghi chú đã nhập?', 'Tạo ' + s.roots + ' ghi chú gốc, gắn thẻ và liên kết ' + s.linked + ' mục, gộp ' + s.merged + ' bản trùng hệt. Một bản sao lưu sẽ được tải về trước.', 'Gom'))) return;
    backup('nao-truoc-khi-gom');
    if (save(next, 'Gom ghi chú đã nhập: ' + s.linked + ' mục')) toast('Đã gom xong. Bấm Đồng bộ để đẩy lên GitHub.');
    render();
  }
  const picker = (label, accept, fn) => h('label', { class: 'file' }, label, h('input', { type: 'file', accept, onchange: (e) => { if (e.target.files[0]) fn(e.target.files[0]); e.target.value = ''; } }));

  async function doSync() {
    if (syncing || !ready) return;
    const cfg = Object.assign({ branch: 'main' }, jget(KEY.cfg, {}), { token: getToken() });
    if (!cfg.owner || !cfg.repo || !cfg.token) { toast('Hãy nhập cấu hình GitHub trong Cài đặt.', true); location.hash = '#settings'; return; }
    syncing = true; $('#sync').disabled = true; toast('Đang đồng bộ...');
    try {
      const sent = clone(), result = await window.GH.sync(cfg, sent, jget(KEY.base, {}));
      /* Giữ cả những sửa đổi phát sinh trong lúc đang đồng bộ */
      const final = C.merge(data, result.data, C.snapshot(sent)).data;
      if (!save(final)) return;
      jset(KEY.base, C.snapshot(result.data)); meta.lastSync = C.now(); jset(KEY.meta, meta);
      toast(result.warning || ('Đồng bộ xong' + (result.conflicts ? ', có ' + result.conflicts + ' bản xung đột.' : '.')), !!result.warning);
      if (!document.querySelector('dialog') && !location.hash.startsWith('#settings')) render();
    } catch (e) { toast('Đồng bộ lỗi: ' + (e instanceof TypeError ? 'không kết nối được mạng.' : e.message), true); }
    finally { syncing = false; $('#sync').disabled = false; }
  }

  function settings() {
    const cfg = Object.assign({ branch: 'main' }, jget(KEY.cfg, {})), has = !!getToken();
    const f = (name, label, value, extra) => h('label', null, label, h('input', Object.assign({ name, value: value || '', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }, extra)));
    return [h('h2', null, 'Cài đặt và bảo mật'),
      h('form', { class: 'card', onsubmit: (e) => {
        e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
        const next = { owner: v.owner.trim(), repo: v.repo.trim(), branch: v.branch.trim() || 'main' };
        if (next.owner !== cfg.owner || next.repo !== cfg.repo || next.branch !== cfg.branch) localStorage.removeItem(KEY.base);
        jset(KEY.cfg, next);
        if (v.token.trim()) { localStorage.removeItem(KEY.token); sessionStorage.removeItem(KEY.token); (v.remember ? localStorage : sessionStorage).setItem(KEY.token, v.token.trim()); }
        toast('Đã lưu cấu hình.'); render();
      } }, h('h3', null, 'Kết nối GitHub (repo dữ liệu RIÊNG TƯ)'),
        f('owner', 'Tên tài khoản GitHub', cfg.owner), f('repo', 'Tên repo dữ liệu', cfg.repo), f('branch', 'Nhánh', cfg.branch),
        f('token', has ? 'Token: đã lưu (ẩn). Để trống nếu không đổi' : 'Fine-grained token', '', { type: 'password' }),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'remember', checked: true }), 'Nhớ token trên máy này (bỏ chọn trên máy lạ)'),
        h('div', { class: 'row' }, h('button', { class: 'primary' }, 'Lưu cấu hình'),
          has ? h('button', { type: 'button', class: 'danger', onclick: async () => { if (await ask('Xóa token?', 'Máy này sẽ ngừng đồng bộ.', 'Xóa token')) { localStorage.removeItem(KEY.token); sessionStorage.removeItem(KEY.token); render(); } } }, 'Xóa token') : null)),
      h('div', { class: 'card' }, h('h3', null, 'Sao lưu và khôi phục'), h('div', { class: 'row' },
        h('button', { onclick: () => { backup(); render(); } }, 'Xuất sao lưu JSON'),
        h('button', { onclick: () => download('KNOWLEDGE.md', C.toMarkdown(data.knowledge), 'text/markdown') }, 'Xuất Markdown'),
        picker('Nhập / gộp (.json, .md)', '.json,.md,.markdown,.txt', importFile), picker('Khôi phục (ghi đè)', '.json', restoreFile),
        h('button', { onclick: organizeNotes }, 'Gom & dọn ghi chú đã nhập')))];
  }

  function render() {
    if (!ready) return;
    const r = location.hash.slice(1) || 'home';
    const view = r.startsWith('k/') ? detail(r.slice(2)) : ({ home: dashboard, ai: aiPage, knowledge: knowledgePage, settings }[r] || dashboard)();
    $('#view').replaceChildren(...view.flat().filter(Boolean));
    document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('on', a.hash === '#' + (r.startsWith('k/') ? 'knowledge' : r)));
  }

  async function init() {
    try {
      const raw = localStorage.getItem(KEY.data); meta = jget(KEY.meta, {});
      if (raw) data = C.normalize(JSON.parse(raw));
      else { const res = await fetch('data/seed.json'); if (!res.ok) throw new Error('không tải được data/seed.json'); data = C.normalize(await res.json()); save(data); }
    } catch (e) {
      /* Không tự ghi đè dữ liệu hỏng */
      const raw = localStorage.getItem(KEY.data);
      $('#view').replaceChildren(h('h2', null, 'Không mở được dữ liệu'), h('p', null, e.message), raw ? h('button', { onclick: () => download('nao-du-lieu-loi.json', raw, 'application/json') }, 'Tải dữ liệu thô về') : '');
      return;
    }
    ready = true; render();
  }
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  window.addEventListener('storage', (e) => { if (e.key === KEY.data && e.newValue) { data = C.normalize(JSON.parse(e.newValue)); if (!document.querySelector('dialog')) render(); } });
  $('#sync').addEventListener('click', doSync);
  init();
})();

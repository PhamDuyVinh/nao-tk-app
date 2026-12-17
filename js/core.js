/* Logic thuần (không đụng DOM) - chạy được cả trên trình duyệt và Node để kiểm thử */
(function (root) {
  'use strict';
  const VERSION = '1.0.0';
  const SEED_TS = '2000-01-01T00:00:00.000Z';
  const LOG_MAX = 300;
  const KINDS = ['ai', 'knowledge'];
  const AI_FIELDS = ['name','provider','website','pricing','strengths','weaknesses','features','limits','api','status','source','verifiedAt'];
  const K_FIELDS = ['title','content','source'];

  const now = () => new Date().toISOString();
  const uid = (p) => p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  const str = (v) => v == null ? '' : String(v);
  const norm = (s) => str(s).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  const fold = (s) => norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const safeId = (v) => /^[A-Za-z0-9_-]{1,80}$/.test(str(v)) && !['__proto__','constructor','prototype'].includes(str(v));
  const safeUrl = (u) => /^https?:\/\//i.test(str(u).trim()) ? str(u).trim() : '';
  const date = (v, d) => { const t = Date.parse(v); return Number.isNaN(t) ? d : new Date(t).toISOString(); };
  const list = (v) => [...new Set((Array.isArray(v) ? v : str(v).split(/[,;]/)).map((x) => str(x).trim()).filter(Boolean))];

  const empty = () => ({ schema: 'nao-brain', schemaVersion: 1, ai: [], knowledge: [], deleted: {}, log: [] });

  function cleanRecord(kind, r) {
    const fields = kind === 'ai' ? AI_FIELDS : K_FIELDS;
    const out = { id: safeId(r.id) ? String(r.id) : uid(kind === 'ai' ? 'ai' : 'kn') };
    fields.forEach((f) => { out[f] = str(r[f]); });
    if (kind === 'ai') {
      out.website = safeUrl(out.website);
      if (!['free','freemium','paid','unknown'].includes(out.pricing)) out.pricing = 'unknown';
    } else {
      out.tags = list(r.tags);
      out.related_ids = list(r.related_ids).filter((i) => safeId(i) && i !== out.id);
    }
    out.createdAt = date(r.createdAt, now());
    out.updatedAt = date(r.updatedAt, out.createdAt);
    return out;
  }

  function normalize(data) {
    if (!data || data.schema !== 'nao-brain') throw new Error('Không phải file dữ liệu Não TK (thiếu schema "nao-brain").');
    if (data.schemaVersion > 1) throw new Error('Dữ liệu thuộc phiên bản mới hơn, hãy cập nhật ứng dụng.');
    if (!Array.isArray(data.ai) || !Array.isArray(data.knowledge)) throw new Error('File hỏng: thiếu danh sách ai/knowledge.');
    const out = empty();
    KINDS.forEach((k) => { out[k] = data[k].filter((r) => r && typeof r === 'object').map((r) => cleanRecord(k, r)); });
    Object.keys(data.deleted || {}).forEach((id) => { if (safeId(id)) out.deleted[id] = date(data.deleted[id], now()); });
    out.log = (Array.isArray(data.log) ? data.log : []).filter((l) => l && l.at && l.text)
      .map((l) => ({ id: str(l.id) || uid('log'), at: str(l.at), text: str(l.text) })).slice(0, LOG_MAX);
    return out;
  }

  /* Dấu vân tay nội dung, bỏ qua thời gian */
  function hash(r) {
    const c = Object.assign({}, r); delete c.createdAt; delete c.updatedAt;
    const s = JSON.stringify(Object.keys(c).sort().map((k) => [k, c[k]]));
    let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36) + '.' + s.length;
  }
  const snapshot = (d) => { const b = {}; KINDS.forEach((k) => d[k].forEach((r) => { b[r.id] = hash(r); })); return b; };

  /* Gộp 3 chiều: base = dấu vân tay ở lần đồng bộ trước */
  function merge(local, remote, base = {}) {
    const out = empty(); let conflicts = 0;
    [local.deleted, remote.deleted].forEach((d) => Object.entries(d).forEach(([id, t]) => {
      if (!out.deleted[id] || t > out.deleted[id]) out.deleted[id] = t;
    }));
    KINDS.forEach((kind) => {
      const L = new Map(local[kind].map((r) => [r.id, r])), R = new Map(remote[kind].map((r) => [r.id, r]));
      new Set([...L.keys(), ...R.keys()]).forEach((id) => {
        const l = L.get(id), r = R.get(id); let win = l || r, lose = null;
        if (l && r && hash(l) !== hash(r)) {
          const lc = base[id] ? hash(l) !== base[id] : l.updatedAt !== SEED_TS;
          const rc = base[id] ? hash(r) !== base[id] : r.updatedAt !== SEED_TS;
          if (lc && !rc) win = l;
          else if (rc && !lc) win = r;
          else { win = l.updatedAt >= r.updatedAt ? l : r; lose = win === l ? r : l; }
        }
        const gone = out.deleted[id];
        if (gone && gone >= win.updatedAt) return;
        delete out.deleted[id];
        out[kind].push(win);
        if (lose) {
          const copy = Object.assign({}, lose, { id: (id.slice(0, 60) + '-xd' + hash(lose).split('.')[0]) });
          const f = kind === 'ai' ? 'name' : 'title';
          copy[f] = '[Bản xung đột] ' + copy[f];
          if (!L.has(copy.id) && !R.has(copy.id) && !out.deleted[copy.id]) { out[kind].push(copy); conflicts++; }
        }
      });
    });
    const logs = new Map([...local.log, ...remote.log].map((l) => [l.id, l]));
    out.log = [...logs.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, LOG_MAX);
    return { data: out, conflicts };
  }

  /* Khôi phục = thay thế toàn bộ, vẫn đúng sau khi đồng bộ */
  function restore(current, backup) {
    const out = normalize(backup), t = now(), keep = new Set();
    KINDS.forEach((k) => out[k].forEach((r) => { r.updatedAt = t; keep.add(r.id); delete out.deleted[r.id]; }));
    out.deleted = Object.assign({}, current.deleted, out.deleted);
    KINDS.forEach((k) => current[k].forEach((r) => { if (!keep.has(r.id)) out.deleted[r.id] = t; }));
    keep.forEach((id) => delete out.deleted[id]);
    return out;
  }

  const shingles = (s) => { const w = norm(s).split(' ').filter(Boolean), set = new Set();
    for (let i = 0; i + 2 < w.length; i++) set.add(w.slice(i, i + 3).join(' ')); return set; };
  function similar(a, b) {
    if (!norm(a) || !norm(b)) return 0;
    if (norm(a) === norm(b)) return 1;
    const A = shingles(a), B = shingles(b); if (!A.size || !B.size) return 0;
    let n = 0; A.forEach((x) => { if (B.has(x)) n++; });
    return n / (A.size + B.size - n);
  }
  const duplicates = (items, rec) => items.filter((k) => k.id !== rec.id &&
    ((norm(k.title) && norm(k.title) === norm(rec.title)) || similar(k.content, rec.content) >= 0.8));

  function search(items, q) {
    const words = fold(q).split(' ').filter(Boolean);
    return items.filter((r) => { const hay = fold(Object.values(r).flat().join(' ')); return words.every((w) => hay.includes(w)); });
  }

  const SECRET = /(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;
  const hasSecret = (v) => SECRET.test(typeof v === 'string' ? v : JSON.stringify(v));

  function toMarkdown(items) {
    return '# Kho tri thức Não TK\n\n' + items.map((k) => {
      const meta = Object.assign({}, k); delete meta.title; delete meta.content;
      return '## ' + k.title.replace(/\n/g, ' ') + '\n<!-- nao: ' + JSON.stringify(meta).replace(/>/g, '\\u003e') + ' -->\n\n' + k.content.trim() + '\n';
    }).join('\n');
  }

  function fromMarkdown(text, fileName) {
    text = str(text).replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
    const own = /^## (.*)\n<!-- nao: (\{.*\}) -->$/gm;
    let m, hits = [];
    while ((m = own.exec(text))) hits.push({ title: m[1], meta: m[2], start: m.index, body: own.lastIndex });
    if (hits.length) return hits.map((h, i) => {
      let meta = {}; try { meta = JSON.parse(h.meta); } catch (e) { /* bỏ qua metadata hỏng */ }
      return cleanRecord('knowledge', Object.assign(meta, { title: h.title, content: text.slice(h.body, hits[i + 1] ? hits[i + 1].start : undefined).trim() }));
    });
    /* Markdown tự do: mỗi tiêu đề # hoặc ## là một ghi chú */
    const out = []; let cur = { title: str(fileName).replace(/\.(md|markdown|txt)$/i, '') || 'Ghi chú', lines: [] }, code = false;
    const push = () => { const content = cur.lines.join('\n').trim(); if (content) {
      const tags = [...content.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu)].map((x) => x[1]).filter((x) => !/^\d+$/.test(x));
      out.push(cleanRecord('knowledge', { title: cur.title, content, tags, source: 'Import: ' + str(fileName) })); } };
    text.split('\n').forEach((line) => {
      if (/^```/.test(line)) code = !code;
      const h = !code && line.match(/^#{1,2} +(.+)$/);
      if (h) { push(); cur = { title: h[1].trim(), lines: [] }; } else cur.lines.push(line);
    });
    push();
    return out;
  }

  /* JSON từ hệ thống cũ: chấp nhận mảng hoặc {knowledge|items|notes|records|data: []} */
  function fromLegacyJson(obj, fileName) {
    const arr = Array.isArray(obj) ? obj : ['knowledge','items','notes','records','data'].map((k) => obj && obj[k]).find(Array.isArray);
    if (!arr) throw new Error('Không tìm thấy danh sách ghi chú trong file JSON.');
    const pick = (r, keys) => { for (const k of keys) if (r[k] != null && r[k] !== '') return r[k]; return ''; };
    return arr.filter((r) => r && typeof r === 'object').map((r) => {
      const content = str(pick(r, ['content','body','text','summary','noi_dung','Nội dung','description']));
      return cleanRecord('knowledge', {
        id: r.id, content: content || JSON.stringify(r, null, 2),
        title: str(pick(r, ['title','name','tieu_de','Tiêu đề','subject'])) || content.slice(0, 60) || 'Không tiêu đề',
        source: str(pick(r, ['source','url','link','nguon','Nguồn'])) || 'Import: ' + str(fileName),
        tags: pick(r, ['tags','tag','topic','category','chu_de']), related_ids: r.related_ids,
        createdAt: pick(r, ['createdAt','created_at','date','timestamp']), updatedAt: pick(r, ['updatedAt','updated_at'])
      });
    });
  }

  /* Thêm ghi chú nhập vào: bỏ qua bản trùng, không ghi đè bản đã có; nối [[Tiêu đề]] thành liên kết */
  function addImported(data, records) {
    let added = 0, skipped = 0; const map = {}, fresh = [];
    records.forEach((r) => {
      const same = data.knowledge.find((k) => norm(k.title) === norm(r.title) && norm(k.content) === norm(r.content));
      if (same) { map[r.id] = same.id; skipped++; return; }
      const rec = Object.assign({}, r);
      if (data.knowledge.some((k) => k.id === rec.id) || data.ai.some((a) => a.id === rec.id)) { rec.id = uid('kn'); map[r.id] = rec.id; }
      if (data.deleted[rec.id]) { delete data.deleted[rec.id]; rec.updatedAt = now(); }
      data.knowledge.push(rec); fresh.push(rec); added++;
    });
    fresh.forEach((rec) => {
      const links = [...rec.content.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)]
        .map((m) => data.knowledge.find((k) => norm(k.title) === norm(m[1]))).filter(Boolean).map((k) => k.id);
      rec.related_ids = list(rec.related_ids.map((i) => map[i] || i).concat(links)).filter((i) => i !== rec.id);
    });
    return { added, skipped };
  }

  const api = { VERSION, SEED_TS, LOG_MAX, now, uid, norm, fold, safeUrl, list, empty, cleanRecord, normalize, hash, snapshot,
    merge, restore, similar, duplicates, search, hasSecret, toMarkdown, fromMarkdown, fromLegacyJson, addImported };
  if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(this);

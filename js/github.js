/* Đồng bộ qua GitHub REST API. Token chỉ được gửi tới api.github.com */
(function () {
  'use strict';
  const API = 'https://api.github.com';
  const b64 = (s) => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(o); };
  const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
  const MESSAGES = { 401: 'Token sai hoặc đã hết hạn.', 403: 'Bị từ chối: thiếu quyền Contents (Read and write) hoặc vượt giới hạn gọi API.', 404: 'Không tìm thấy repo/nhánh, hoặc token chưa được cấp cho repo này.' };

  async function call(cfg, path, opt = {}) {
    const res = await fetch(API + '/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) + path, {
      method: opt.method || 'GET', cache: 'no-store',
      headers: { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json' },
      body: opt.body ? JSON.stringify(opt.body) : undefined
    });
    if (!res.ok) { const e = new Error(MESSAGES[res.status] || 'GitHub báo lỗi ' + res.status); e.status = res.status; throw e; }
    return res.json();
  }
  const filePath = (p) => '/contents/' + p.split('/').map(encodeURIComponent).join('/');

  async function read(cfg, path) {
    try {
      const f = await call(cfg, filePath(path) + '?ref=' + encodeURIComponent(cfg.branch));
      /* File trên 1 MB: Contents API không trả nội dung, phải lấy qua blob */
      const content = f.content ? f.content : (await call(cfg, '/git/blobs/' + f.sha)).content;
      return { sha: f.sha, text: unb64(content) };
    } catch (e) { if (e.status === 404) return null; throw e; }
  }
  const write = (cfg, path, text, sha) => call(cfg, filePath(path), { method: 'PUT',
    body: { message: 'Não TK: cập nhật ' + path, content: b64(text), branch: cfg.branch, sha: sha || undefined } });

  async function sync(cfg, local, base) {
    const repo = await call(cfg, '');
    if (repo.private !== true) throw new Error('DỪNG: repo dữ liệu đang CÔNG KHAI. Hãy chuyển sang Private rồi đồng bộ lại.');
    await call(cfg, '/branches/' + encodeURIComponent(cfg.branch));
    for (let attempt = 1; ; attempt++) {
      const file = await read(cfg, 'data/brain.json');
      let remote = Core.empty();
      if (file) { try { remote = Core.normalize(JSON.parse(file.text)); } catch (e) { throw new Error('data/brain.json trên GitHub bị hỏng, không ghi đè. ' + e.message); } }
      const result = Core.merge(local, remote, base);
      if (Core.hasSecret(result.data)) throw new Error('Phát hiện chuỗi giống token/API key trong dữ liệu. Hãy xóa trước khi đồng bộ.');
      const changed = !file || JSON.stringify(result.data) !== JSON.stringify(remote);
      try {
        if (changed) await write(cfg, 'data/brain.json', JSON.stringify(result.data, null, 2), file && file.sha);
      } catch (e) { if ((e.status === 409 || e.status === 422) && attempt < 3) continue; throw e; }
      /* Bản Markdown để AI khác đọc; lỗi ở đây không làm hỏng dữ liệu chính */
      try {
        const md = Core.toMarkdown(result.data.knowledge), old = await read(cfg, 'data/KNOWLEDGE.md');
        if (!old || old.text !== md) await write(cfg, 'data/KNOWLEDGE.md', md, old && old.sha);
      } catch (e) { result.warning = 'Chưa cập nhật được KNOWLEDGE.md: ' + e.message; }
      return result;
    }
  }
  window.GH = { sync };
})();

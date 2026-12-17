const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const C = require('../js/core.js');
const seed = () => C.normalize(JSON.parse(fs.readFileSync(path.join(__dirname, '../data/seed.json'))));
const later = '2030-01-01T00:00:00.000Z';

test('dữ liệu mẫu hợp lệ, liên kết không gãy', () => {
  const d = seed(); assert.equal(d.ai.length, 6);
  d.knowledge.forEach((k) => k.related_ids.forEach((i) => assert.ok(d.knowledge.some((x) => x.id === i))));
});
test('tìm không dấu', () => assert.equal(C.search(seed().knowledge, 'kiem chung quy tac').length >= 1, true));
test('phát hiện trùng', () => {
  const d = seed(); assert.equal(C.duplicates(d.knowledge, { id: 'x', title: '  mẫu PROMPT chuẩn ', content: 'khác' }).length, 1);
  assert.equal(C.duplicates(d.knowledge, { id: 'x', title: 'Mới', content: 'nội dung hoàn toàn khác biệt ở đây' }).length, 0);
});
test('gộp: một bên sửa thì lấy bên sửa', () => {
  const a = seed(), b = seed(), base = C.snapshot(a); b.ai[0].name = 'Claude mới'; b.ai[0].updatedAt = later;
  const m = C.merge(a, b, base); assert.equal(m.conflicts, 0); assert.equal(m.data.ai.find((x) => x.id === b.ai[0].id).name, 'Claude mới');
});
test('gộp: hai bên sửa thì giữ cả hai, đồng bộ lại không nhân bản', () => {
  const a = seed(), b = seed(), base = C.snapshot(a);
  a.knowledge[0].content = 'A'; a.knowledge[0].updatedAt = '2029-01-01T00:00:00.000Z'; b.knowledge[0].content = 'B'; b.knowledge[0].updatedAt = later;
  const m = C.merge(a, b, base); assert.equal(m.conflicts, 1); assert.equal(m.data.knowledge.length, 4);
  assert.equal(C.merge(a, m.data, base).data.knowledge.length, 4);
});
test('mục đã xóa không sống lại', () => {
  const a = seed(), b = seed(); a.ai = a.ai.filter((x) => x.id !== 'ai-claude'); a.deleted['ai-claude'] = later;
  assert.ok(!C.merge(a, b).data.ai.some((x) => x.id === 'ai-claude'));
});
test('khôi phục vẫn đúng sau đồng bộ', () => {
  const backup = seed(), cur = seed(); cur.knowledge.push(C.cleanRecord('knowledge', { id: 'kn-them', title: 'Thêm sau' }));
  cur.ai = cur.ai.slice(1); cur.deleted['ai-claude'] = '2020-01-01T00:00:00.000Z'; /* xóa TRƯỚC khi khôi phục */
  const m = C.merge(C.restore(cur, backup), cur).data;
  assert.ok(m.ai.some((x) => x.id === 'ai-claude')); assert.ok(!m.knowledge.some((x) => x.id === 'kn-them'));
});
test('Markdown xuất rồi nhập lại giữ nguyên, kể cả tiêu đề con', () => {
  const d = seed(); d.knowledge[0].content = 'Mở đầu\n\n## Mục con\nhết -->';
  assert.deepEqual(C.fromMarkdown(C.toMarkdown(d.knowledge), 'x.md'), d.knowledge);
});
test('Markdown cũ: tách tiêu đề, thẻ và [[liên kết]]', () => {
  const d = C.empty(), r = C.addImported(d, C.fromMarkdown('## Một\nxem [[Hai]] #dự-án\n## Hai\nnội dung', 'MASTER_MEMORY.md'));
  assert.equal(r.added, 2); assert.deepEqual(d.knowledge[0].related_ids, [d.knowledge[1].id]); assert.deepEqual(d.knowledge[0].tags, ['dự-án']);
  assert.equal(C.addImported(d, C.fromMarkdown('## Hai\nnội dung', 'b.md')).skipped, 1);
});
test('JSON cũ và dữ liệu độc hại', () => {
  assert.equal(C.fromLegacyJson({ items: [{ name: 'A', text: 'b', tags: 'x, y' }] }, 'o.json')[0].tags.length, 2);
  assert.equal(C.cleanRecord('ai', { website: 'javascript:alert(1)' }).website, '');
  assert.throws(() => C.normalize({ a: 1 }));
  assert.ok(C.hasSecret('ghp_' + 'a'.repeat(36))); assert.ok(!C.hasSecret('task-list bình thường'));
});

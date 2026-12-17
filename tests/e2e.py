"""Kiểm thử trình duyệt, giả lập GitHub API. Chạy: python3 tests/e2e.py"""
import base64, functools, http.server, json, pathlib, threading
from playwright.sync_api import sync_playwright

APP = pathlib.Path(__file__).resolve().parent.parent
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(APP)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_port}/"

files, state = {}, {"private": True, "n": 0}
CORS = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,PUT"}
def gh(route):
    req = route.request
    def out(code, body): route.fulfill(status=code, headers=CORS, content_type="application/json", body=json.dumps(body))
    if req.method == "OPTIONS": return route.fulfill(status=204, headers=CORS)
    path = req.url.split("/repos/me/data", 1)[1].split("?")[0]
    if path == "": return out(200, {"private": state["private"]})
    if path.startswith("/branches/"): return out(200, {})
    name = path.replace("/contents/", "")
    if req.method == "GET":
        return out(200, files[name]) if name in files else out(404, {})
    body = req.post_data_json
    if name in files and body.get("sha") != files[name]["sha"]: return out(409, {})
    state["n"] += 1
    files[name] = {"sha": str(state["n"]), "content": body["content"]}
    out(200, {})
remote = lambda: json.loads(base64.b64decode(files["data/brain.json"]["content"]))

results = []
def check(label, ok):
    results.append(ok); print(("ĐẠT  " if ok else "LỖI  ") + label)

with sync_playwright() as p:
    browser = p.chromium.launch()
    def device(**kw):
        ctx = browser.new_context(accept_downloads=True, **kw)
        ctx.route("https://api.github.com/**", gh)
        page = ctx.new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.goto(URL); page.wait_for_selector("text=Việc cần xử lý")
        return page, errors
    def add_k(page, title, content, link=None):
        page.goto(URL + "#knowledge"); page.click("text=+ Thêm tri thức")
        page.fill("dialog [name=title]", title); page.fill("dialog [name=content]", content)
        if link: page.select_option("dialog [name=related_ids]", label=link)
        page.click("dialog >> text=Lưu")
    def connect(page):
        page.goto(URL + "#settings")
        for k, v in {"owner": "me", "repo": "data", "token": "test-token"}.items(): page.fill(f"[name={k}]", v)
        page.click("text=Lưu cấu hình"); page.click("#sync"); page.wait_for_selector("#sync:not([disabled])")

    pc, e1 = device(viewport={"width": 1280, "height": 800})
    pc.goto(URL + "#ai"); check("Hiển thị 6 AI mẫu", pc.locator("article").count() == 6)
    pc.click("text=+ Thêm AI"); pc.fill("dialog [name=name]", "AI Thử"); pc.click("dialog >> text=Lưu")
    check("Thêm AI", pc.locator("article", has_text="AI Thử").count() == 1)
    pc.locator("article", has_text="AI Thử").get_by_role("button", name="Sửa").click(); pc.fill("dialog [name=provider]", "Hãng X"); pc.click("dialog >> text=Lưu")
    check("Sửa AI", pc.locator("article", has_text="Hãng X").count() == 1)
    pc.fill("[type=search]", "hang x"); check("Tìm AI không dấu", pc.locator("article").count() == 1)
    pc.locator("article").get_by_role("button", name="Xóa").click(); pc.click("dialog >> text=Hủy")
    check("Hủy xóa giữ nguyên", pc.locator("article").count() == 1)
    pc.locator("article").get_by_role("button", name="Xóa").click(); pc.click("dialog.confirm button.danger"); pc.wait_for_timeout(200)
    check("Xóa AI", pc.locator("article").count() == 0)
    pc.fill("[type=search]", ""); boxes = pc.locator("article [type=checkbox]"); boxes.nth(0).check(); boxes.nth(1).check()
    check("So sánh AI", pc.locator("table th").count() > 8)

    add_k(pc, "Ghi chú A", "nội dung <img src=x onerror=alert(1)>", link="Mẫu prompt chuẩn")
    pc.locator("a.card", has_text="Ghi chú A").click()
    check("Mã HTML chỉ hiển thị như chữ", pc.locator("main img").count() == 0)
    pc.click("ul.links >> text=Mẫu prompt chuẩn"); pc.wait_for_url("**#k/kn-prompt"); pc.wait_for_timeout(200); check("Bấm liên kết chéo", pc.locator("article h2").inner_text() == "Mẫu prompt chuẩn")
    check("Liên kết ngược", pc.locator("ul.links >> text=Ghi chú A").count() == 1)
    add_k(pc, "ghi chú a", "khác"); check("Cảnh báo trùng tiêu đề", pc.locator("dialog.confirm", has_text="trùng").count() == 1)
    pc.click("dialog.confirm >> text=Hủy"); pc.click("dialog.editor >> text=Hủy")

    pc.goto(URL + "#settings")
    with pc.expect_download() as dl: pc.click("text=Xuất sao lưu JSON")
    backup = pathlib.Path(dl.value.path()).read_text("utf8")
    check("Xuất JSON, không chứa token", json.loads(backup)["schema"] == "nao-brain" and "test-token" not in backup)
    add_k(pc, "Thêm sau sao lưu", "sẽ biến mất khi khôi phục")
    pc.goto(URL + "#settings")
    with pc.expect_download():
        pc.locator("label.file", has_text="Khôi phục").locator("input").set_input_files({"name": "b.json", "mimeType": "application/json", "buffer": backup.encode()})
        pc.click("dialog.confirm button.danger"); pc.wait_for_timeout(200)
    pc.goto(URL + "#knowledge"); check("Khôi phục ghi đè", pc.locator("a.card", has_text="Thêm sau sao lưu").count() == 0 and pc.locator("a.card").count() == 4)
    pc.goto(URL + "#settings")
    pc.locator("label.file", has_text="Nhập").locator("input").set_input_files({"name": "cu.md", "mimeType": "text/markdown", "buffer": "## Từ hệ cũ\nnội dung cũ".encode()})
    pc.click("dialog.confirm button.danger"); pc.wait_for_selector("#toast:has-text('Đã nhập')"); pc.goto(URL + "#knowledge"); check("Nhập Markdown", pc.locator("a.card", has_text="Từ hệ cũ").count() == 1)

    state["private"] = False; connect(pc)
    check("Chặn đồng bộ vào repo công khai", not files and "CÔNG KHAI" in pc.locator("#toast").inner_text())
    state["private"] = True; pc.click("#sync"); pc.wait_for_selector("#sync:not([disabled])")
    check("Đẩy brain.json và KNOWLEDGE.md", "data/brain.json" in files and "data/KNOWLEDGE.md" in files)

    phone, e2 = device(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    connect(phone); phone.goto(URL + "#knowledge")
    check("Màn hình điện thoại nhận dữ liệu", phone.locator("a.card", has_text="Ghi chú A").count() == 1)
    add_k(phone, "Từ điện thoại", "xin chào"); phone.click("#sync"); phone.wait_for_selector("#sync:not([disabled])")
    pc.click("#sync"); pc.wait_for_selector("#sync:not([disabled])"); pc.goto(URL + "#knowledge")
    check("Đồng bộ 2 chiều", pc.locator("a.card", has_text="Từ điện thoại").count() == 1)
    check("Không nhân bản sau đồng bộ", len(remote()["knowledge"]) == len({k["id"] for k in remote()["knowledge"]}) == 6)
    wide = []
    for r in ["home", "ai", "knowledge", "settings", "k/kn-prompt"]:
        phone.goto(URL + "#" + r); phone.wait_for_timeout(150)
        if phone.evaluate("document.documentElement.scrollWidth > innerWidth"): wide.append(r)
    check("Không tràn ngang trên điện thoại " + " ".join(wide), not wide)
    phone.goto(URL + "#home"); phone.screenshot(path="/tmp/phone.png")
    pc.goto(URL + "#home"); pc.screenshot(path="/tmp/pc.png")
    check("Không có lỗi JavaScript", not e1 and not e2)
    if e1 or e2: print(e1, e2)
    browser.close()
print(f"{sum(results)}/{len(results)} đạt"); raise SystemExit(0 if all(results) else 1)

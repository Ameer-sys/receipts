import sys, http.server, threading, functools
from playwright.sync_api import sync_playwright
root, out = sys.argv[1], sys.argv[2]
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=root))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{srv.server_port}/"
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    for name, w, h in [("m", 390, 800), ("d", 1280, 760)]:
        pg = b.new_page(viewport={"width": w, "height": h})
        pg.on("console", lambda m: m.type in ("error", "warning") and "GPU stall" not in m.text and print(name, m.type, m.text[:200]))
        pg.on("pageerror", lambda e: print(name, "PAGEERROR", e))
        pg.goto(url); pg.wait_for_timeout(9000); pg.screenshot(path=f"{out}/{name}_home.png")
        pg.click("#demo"); n = pg.locator("#ticks i").count()
        for i in range(n):
            pg.wait_for_timeout(9000 if i == n - 1 else 5000); pg.screenshot(path=f"{out}/{name}_s{i}.png"); pg.click("#next")
        pg.wait_for_timeout(500)
        for y in range(0, pg.evaluate("document.body.scrollHeight"), 500): pg.evaluate(f"scrollTo(0,{y})"); pg.wait_for_timeout(80)
        pg.wait_for_timeout(1200); print(name, "overflow", pg.evaluate("document.documentElement.scrollWidth-innerWidth"))
        pg.evaluate("scrollTo(0,0)"); pg.screenshot(path=f"{out}/{name}_dash.png", full_page=True)
        pg.click("[data-do=share]"); pg.wait_for_timeout(1500); pg.screenshot(path=f"{out}/{name}_share.png")
        if name == "m":
            pg.reload(); pg.set_input_files("#file", "/tmp/fixture.zip"); pg.wait_for_selector("#story h2", timeout=20000); print("zip:", pg.inner_text("#say"))
    b.close()

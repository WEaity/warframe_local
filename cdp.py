"""Minimal Chrome DevTools Protocol driver: launch, navigate, evaluate, screenshot."""
import json, os, subprocess, tempfile, time, urllib.request
import websocket

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
PROFILE = os.path.join(tempfile.gettempdir(), "cdp-profile-wf")


class Chrome:
    def __init__(self, port=9333, width=1460, height=1000):
        self.port = port
        self.proc = subprocess.Popen([
            CHROME, f"--remote-debugging-port={port}", f"--user-data-dir={PROFILE}",
            "--headless=new", "--no-first-run", "--no-default-browser-check",
            "--disable-gpu", "--hide-scrollbars", f"--window-size={width},{height}",
            "--allow-file-access-from-files", "about:blank",
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.ws = None
        self.mid = 0
        for _ in range(60):
            try:
                tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json"))
                page = [t for t in tabs if t["type"] == "page"][0]
                self.ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=60)
                break
            except Exception:
                time.sleep(0.3)
        if not self.ws:
            raise RuntimeError("cannot attach to chrome")

    def send(self, method, params=None, timeout=60):
        self.mid += 1
        mid = self.mid
        self.ws.send(json.dumps({"id": mid, "method": method, "params": params or {}}))
        self.ws.settimeout(timeout)
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg["result"]

    def goto(self, url, wait=2.0):
        self.send("Page.enable")
        self.send("Page.navigate", {"url": url})
        time.sleep(wait)

    def eval(self, expr, await_promise=False):
        r = self.send("Runtime.evaluate", {
            "expression": expr, "returnByValue": True, "awaitPromise": await_promise,
        })
        if r.get("exceptionDetails"):
            raise RuntimeError(r["exceptionDetails"].get("exception", {}).get("description", "js error"))
        return r["result"].get("value")

    def shot(self, path, full_page=False):
        opts = {"format": "png"}
        if full_page:
            h = self.eval("document.documentElement.scrollHeight")
            self.send("Emulation.setDeviceMetricsOverride",
                      {"width": 1460, "height": h, "deviceScaleFactor": 1, "mobile": False})
            time.sleep(0.3)
        data = self.send("Page.captureScreenshot", opts)["data"]
        import base64
        with open(path, "wb") as f:
            f.write(base64.b64decode(data))
        if full_page:
            self.send("Emulation.clearDeviceMetricsOverride")

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass
        try:
            self.proc.kill()
        except Exception:
            pass

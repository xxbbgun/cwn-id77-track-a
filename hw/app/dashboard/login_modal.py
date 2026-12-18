#!/usr/bin/env python3
"""Log in to modal.com once in a visible browser and save the Playwright storage state OUTSIDE
the repo (~/.hw77a/modal-storage-state.json). Used by server.py pane 1 and the back-check video.
Never commit it and never copy it to the GPU box.

    python login_modal.py      # log in by hand, then press Enter here
"""
import os

from playwright.sync_api import sync_playwright

OUT = os.path.expanduser(os.environ.get("MODAL_STATE", "~/.hw77a/modal-storage-state.json"))

if __name__ == "__main__":
    os.makedirs(os.path.dirname(OUT), mode=0o700, exist_ok=True)
    with sync_playwright() as pw:
        br = pw.chromium.launch(headless=False)
        ctx = br.new_context(viewport={"width": 1280, "height": 800})
        ctx.new_page().goto("https://modal.com/login")
        input("Log in to Modal in the browser window, open your Apps page, then press Enter here… ")
        ctx.storage_state(path=OUT)
        os.chmod(OUT, 0o600)
        br.close()
    print(f"saved {OUT}")

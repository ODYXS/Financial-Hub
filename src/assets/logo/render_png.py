"""Render the four square ODYXS mark variants (odyxs-*.svg) to 1024 px PNGs next to them.
Usage: python render_png.py   (needs `pip install playwright` and `python -m playwright install chromium`)"""
import pathlib
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).parent
NAMES = ('black', 'white', 'on-white', 'on-black')

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 1024, 'height': 1024})
    for name in NAMES:
        svg = (HERE / f'odyxs-{name}.svg').read_text(encoding='utf-8')
        page.set_content(f'<body style="margin:0;background:transparent"><div style="width:1024px;height:1024px">{svg}</div></body>')
        page.locator('svg').evaluate('e => { e.setAttribute("width", 1024); e.setAttribute("height", 1024); }')
        page.screenshot(path=str(HERE / f'odyxs-{name}-1024.png'), omit_background=True)
    browser.close()

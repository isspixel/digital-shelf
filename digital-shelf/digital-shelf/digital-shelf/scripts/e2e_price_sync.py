"""
Reproducible end-to-end demo (demo mode, same browser):
  1. Sign in to the Control Center as an Atlas owner.
  2. Create a product in the catalog.
  3. Place it on a display's layout and publish the layout.
  4. Open the Display Client for that display in a second tab (same origin).
  5. Draft a new price, publish it, and confirm the display renders the new price and acknowledges it.

Usage (with `npm run dev:admin` and `npm run dev:display` running):
  python3 scripts/e2e_price_sync.py [--base http://localhost:5173] [--shots /tmp/shots]
Requires: pip install playwright && python -m playwright install chromium
"""
import argparse, os, re, sys
from playwright.sync_api import sync_playwright, expect

p = argparse.ArgumentParser()
p.add_argument("--base", default="http://localhost:5173")
p.add_argument("--shots", default="/tmp/shots")
args = p.parse_args()
os.makedirs(args.shots, exist_ok=True)

DISPLAY_ID = "dsp_sale_fresh"        # 32 units, 30 used -> 2 free units
PRODUCT = "Demo Yogurt Pro"
SKU = "DEMO-YGT-01"
NEW_PRICE = "9.90"
PRICE_CHANGE_TARGET = "11.00"       # on the seeded Gala Apples product

def step(msg): print(f"✔ {msg}", flush=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    admin = ctx.new_page()
    admin.goto(f"{args.base}/#/overview")

    admin.get_by_role("button", name=re.compile("Atlas Market · Owner")).click()
    expect(admin.get_by_role("heading", level=1)).to_contain_text("Overview")
    step("signed in as Atlas owner")

    # 2. Create product
    admin.goto(f"{args.base}/#/products")
    admin.get_by_role("button", name="Add product").first.click()
    admin.get_by_label("Name", exact=True).fill(PRODUCT)
    admin.get_by_label("SKU", exact=True).fill(SKU)
    admin.get_by_label("Standard price (DH)").fill(NEW_PRICE)
    admin.locator('button[form="product-form"]').click()
    expect(admin.get_by_role("cell", name=PRODUCT)).to_be_visible()
    step(f"created product {PRODUCT} at {NEW_PRICE} DH")

    # 3. Place on display and publish layout
    admin.goto(f"{args.base}/#/displays?d={DISPLAY_ID}")
    expect(admin.get_by_role("heading", level=1, name="Salé · Fresh wall")).to_be_visible()
    admin.get_by_label("Product to add").select_option(label=f"{PRODUCT} · {NEW_PRICE} DH")
    admin.get_by_role("button", name="Add to layout (4 units)").click()
    admin.get_by_role("button", name="Publish layout").click()
    admin.get_by_role("button", name="Publish to display").click()
    expect(admin.get_by_text("Draft matches published")).to_be_visible()
    step("layout published")
    admin.screenshot(path=f"{args.shots}/1-layout-published.png", full_page=True)

    # 4. Display client in a second tab, same origin
    display = ctx.new_page()
    display.set_viewport_size({"width": 1920, "height": 540})
    display.goto(f"{args.base}/display-app/?display={DISPLAY_ID}")
    item = display.get_by_role("listitem").filter(has_text=PRODUCT)
    expect(item).to_be_visible(timeout=10000)
    expect(item).to_contain_text("9.90")
    step("display shows the new product at 9.90")
    display.screenshot(path=f"{args.shots}/2-display-before.png")

    # 5. Draft and publish a price change
    admin.goto(f"{args.base}/#/pricing")
    row = admin.get_by_role("row").filter(has_text="Gala Apples")
    row.get_by_role("button", name="Draft change").click()
    admin.get_by_label("New standard price (DH)").fill(PRICE_CHANGE_TARGET)
    admin.get_by_role("button", name="Save draft").click()
    draft_row = admin.get_by_role("row").filter(has_text="Gala Apples").filter(has_text="Publish")
    draft_row.get_by_role("button", name="Publish").click()
    expect(admin.get_by_role("dialog")).to_contain_text("Confirm major price change")
    admin.get_by_role("button", name="Publish now").click()
    expect(admin.get_by_text("Price published. Displays are being updated.")).to_be_visible()
    step("price change published (Gala Apples → 11.00 DH)")

    apples = display.get_by_role("listitem").filter(has_text="Gala Apples")
    expect(apples).to_contain_text("11.00", timeout=10000)
    step("display rendered the new price without a reload")
    display.screenshot(path=f"{args.shots}/3-display-after.png")

    # 6. Acknowledgment reflected in the Control Center
    admin.goto(f"{args.base}/#/monitoring")
    expect(admin.get_by_text("Synced · v").first).to_be_visible(timeout=20000)
    step("Control Center shows the display as synced to the published version")
    admin.screenshot(path=f"{args.shots}/4-monitoring.png", full_page=True)

    browser.close()
print("DEMO OK")

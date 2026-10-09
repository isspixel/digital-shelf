# Demo walkthrough

Start both dev servers (`npm run dev:display` in one terminal, `npm run dev:admin` in another), then open
http://localhost:5173. Sign in as "Samira Benali (Atlas owner)".

1. Product Catalog → Add product (price 9.90).
2. Display Management → "Salé · Fresh wall" → add the product → Publish layout.
3. Open the display: http://localhost:5173/display-app/?display=dsp_sale_fresh (same browser).
4. Pricing → draft a new price for Gala Apples → Publish (confirm the major-change dialog).
5. The display updates without a reload; Monitoring shows the display synced.

Automated version: `python3 scripts/e2e_price_sync.py` (needs `pip install playwright` and
`python -m playwright install chromium`). Screenshots go to /tmp/shots.

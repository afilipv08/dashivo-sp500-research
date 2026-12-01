# Trading/ — analizele zilnice Claude (16:45, L–V)

Sarcina programată „Analiză trading intraday 16:45 (L–V)” scrie aici câte un fișier pe rulare:
`YYYY-MM-DD_HHMM_intraday.json` (ora României). La push pe `main`, workflow-ul „Update site”
le publică pe https://afilipv08.github.io/dashivo-sp500-research/trading/ (vezi `build_trading()` în `build_site.py`).

Format (toate prețurile în $, procentele ca numere, câmpurile necunoscute = null, niciodată estimate):

```json
{
  "date": "2026-12-01", "time": "16:45", "type": "intraday",
  "account_usd": 1000, "risk_pct": 1, "max_leverage": 5,
  "positions": [{
    "ticker": "LOGI", "name": "Logitech", "direction": "short",
    "entry_limit": 99.30, "sl": 100.50, "tp": 96.90,
    "sl_pct": 1.21, "tp_pct": 2.42, "sl_margin_pct": 6.04, "tp_margin_pct": 12.08,
    "leverage": 5, "rr": 2.0, "amount_usd": 165.5,
    "cancel_by": "2026-12-01 19:00", "close_by": "2026-12-01 22:45",
    "catalyst": "…", "technical": "…", "risk": "…", "status": "în așteptare"
  }],
  "no_trade_reason": null,
  "existing": [{"item": "LOGI short limită 99,30", "action": "…"}],
  "data_gaps": [],
  "sources": [{"title": "…", "url": "https://…"}],
  "notion_url": "https://app.notion.com/p/…"
}
```

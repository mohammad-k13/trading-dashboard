# Ingest API

Your local Python trading tools can push their data to the dashboard automatically.

```
POST /api/ingest
Authorization: Bearer <INGEST_TOKEN>
Content-Type: application/json
```

- **Idempotent:** every row is upserted by `external_id`. If you leave `external_id` out, a stable hash
  of the row's identifying fields is used, so sending the same payload twice changes nothing. The
  second response reports those rows as `skipped`.
- **Units:** all prices and money fields are in **Rial**. The server converts them to Toman.
- **Timestamps:** ISO 8601 strings (`"2026-11-08T06:15:00Z"`), unix seconds, or unix milliseconds.
- **Mode:** each request is either `paper` or `live`. Send two requests if you have both.
- **Token:** the token is `INGEST_TOKEN` until you rotate it in Settings (تنظیمات). After a
  rotation, only the new token works.

## Body

```json
{
  "mode": "paper",
  "orders": [],
  "fills": [],
  "trades": [],
  "equity": [],
  "activities": []
}
```

Every array is optional. Each one accepts at most 5,000 rows (10,000 for `fills`, `activities`;
20,000 for `equity`).

### Response

```json
{
  "ok": true,
  "result": {
    "orders":     { "inserted": 2, "updated": 0, "skipped": 0, "errors": [] },
    "fills":      { "inserted": 0, "updated": 0, "skipped": 0, "errors": [] },
    "trades":     { "inserted": 1, "updated": 0, "skipped": 3, "errors": [] },
    "equity":     { "inserted": 1, "updated": 0, "skipped": 0, "errors": [] },
    "activities": { "inserted": 0, "updated": 0, "skipped": 0, "errors": [] }
  }
}
```

The status codes are:

| Status | Meaning |
| --- | --- |
| `200` | All rows were accepted. |
| `207` | Some rows failed. `errors` lists their index and the reason. |
| `401` | The token is missing or wrong. |
| `422` | The body itself is invalid, for example a missing `mode`. |

## Mapping your local JSON files

### Orders: `{symbol, side, qty, price, stop, target, status}`

| Local field | API field | Notes |
| --- | --- | --- |
| `symbol` | `symbol` | |
| `side` | `side` | `buy` or `sell`. Anything starting with `s` counts as a sell. |
| `qty` | `qty` | |
| `price` | `price` | Rial |
| `stop` | `stop` | Rial. `0` or `null` means no stop. |
| `target` | `target` | Rial |
| `status` | `status` | `draft`, `blocked`, `approved`, `sent`, `filled`, `partially_filled`, `cancelled` and `expired` are used as-is. The aliases `open` and `pending` map to `sent`, `done` to `filled`, and `canceled` to `cancelled`. |
| | `external_id` | Recommended: your local order id. |
| | `created_at`, `source`, `setup_tags`, `note`, `company_name`, `risk_verdict` | Optional. |

`source` is one of `scanner`, `signal`, `news` or `manual`. The value `telegram` is mapped to `signal`.

### Closed trades: `{symbol, qty, buy, sell, pnl_rial, r, opened, closed, reason}`

The fields keep the same names in the API.

| Field | Notes |
| --- | --- |
| `buy` / `sell` | Average entry and exit prices, in Rial. |
| `pnl_rial` | Optional. If you leave it out, it is computed net of the fees in Settings. |
| `r` | Optional. If you leave it out, it is computed from `stop`. |
| `reason` | `stop` (or `sl`), `target` (or `tp`), `manual` or `time`. Anything else becomes `other`. |
| `stop`, `target` | Optional. The planned prices, in Rial. They are used for R and the discipline stats. |
| `followed_plan`, `setup_tags`, `source`, `external_id`, `fees_rial` | Optional. |

### Equity snapshots: `{t, equity}`

`equity` (and the optional `cash`) are in Rial. Snapshots are unique on `(t, mode)`, so re-sending
one updates it rather than duplicating it.

### Fills and activities (optional)

```json
{ "order_external_id": "ord-1042", "filled_at": "2026-11-08T06:02:11Z", "qty": 50000, "price": 5480, "fee_rial": 10170 }
{ "ts": "2026-11-08T05:20:00Z", "type": "scan", "symbol": "فولاد", "title": "اسکنر فولاد را پیدا کرد" }
```

- `fee_rial` is optional. If you leave it out, the fee is computed from Settings.
- Activity `type` is one of `scan`, `news_check`, `plan`, `risk_check`, `order_created`, `approval`,
  `fill`, `alert`, `exit`, `note` or `rule_change`.

## Example payload

```json
{
  "mode": "live",
  "orders": [
    { "external_id": "ord-1042", "symbol": "فولاد", "side": "buy", "qty": 50000, "price": 5480,
      "stop": 5260, "target": 5950, "status": "filled", "source": "scanner", "setup_tags": ["پولبک"] }
  ],
  "fills": [
    { "order_external_id": "ord-1042", "filled_at": "2026-11-08T06:02:11Z", "qty": 50000, "price": 5480 }
  ],
  "trades": [
    { "symbol": "شپنا", "qty": 30000, "buy": 7210, "sell": 7590, "pnl_rial": 9312000, "r": 1.4,
      "opened": "2026-11-01T06:10:00Z", "closed": "2026-11-05T07:40:00Z", "reason": "target", "stop": 7000 }
  ],
  "equity": [
    { "t": "2026-11-08T09:00:00Z", "equity": 3012500000 }
  ]
}
```

## Python sync script

```python
import json, os, requests

URL = os.environ.get("DASHBOARD_URL", "https://your-app.vercel.app") + "/api/ingest"
TOKEN = os.environ["INGEST_TOKEN"]

def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default

orders = load("orders.json", [])
trades = load("closed_trades.json", [])
equity = load("equity.json", [])

payload = {
    "mode": "paper",
    "orders": [
        {**o, "external_id": str(o.get("id", ""))} if o.get("id") else o
        for o in orders
    ],
    "trades": trades,          # same field names: symbol, qty, buy, sell, pnl_rial, r, opened, closed, reason
    "equity": equity,          # [{"t": ..., "equity": <rial>}]
}

r = requests.post(URL, json=payload, headers={"Authorization": f"Bearer {TOKEN}"}, timeout=30)
print(r.status_code, json.dumps(r.json(), ensure_ascii=False, indent=2))
```

Run it from cron or after each trading session. Because the endpoint is idempotent, sending the
full files every time is safe.

## Export

When you are logged in:

- `GET /api/export?format=json` returns everything as JSON.
- `GET /api/export?format=csv&table=trades` returns one table as CSV. `table` is one of `orders`,
  `fills`, `trades`, `equity`, `activities` or `journal`.

The import page (ورود و خروج داده) accepts CSV files with the same column names as this API.

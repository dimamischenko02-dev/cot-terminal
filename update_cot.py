import os, json, urllib.request, urllib.parse, urllib.error
from datetime import datetime, timezone

SOURCES = {
    "EUR": ("gpe5-46if", "099741", "tff"),
    "GBP": ("gpe5-46if", "096742", "tff"),
    "XAU": ("72hh-3qpy", "088691", "disagg"),
}

HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "application/json",
}

def fetch_cftc(dataset, code, limit=320):
    where_encoded = urllib.parse.quote(f"cftc_contract_market_code='{code}'", safe="=")
    queries = [
        f"cftc_contract_market_code={code}&$order=report_date_as_yyyy_mm_dd%20DESC&$limit={limit}",
        f"$where={where_encoded}&$order=report_date_as_yyyy_mm_dd%20DESC&$limit={limit}",
    ]
    errors = []
    for host in ("publicreporting.cftc.gov", "publicreportinghub.cftc.gov"):
        for q in queries:
            url = f"https://{host}/resource/{dataset}.json?{q}"
            req = urllib.request.Request(url, headers=HEADERS)
            try:
                with urllib.request.urlopen(req, timeout=25) as resp:
                    raw = resp.read().decode("utf-8")
                    data = json.loads(raw)
                    if not isinstance(data, list) or not data:
                        raise ValueError(f"Empty/unexpected JSON ({len(raw)} bytes): {raw[:200]}")
                    return data
            except urllib.error.HTTPError as e:
                body = ""
                try:
                    body = e.read().decode("utf-8", errors="replace")[:300]
                except Exception:
                    pass
                msg = f"{host} | HTTP {e.code} {e.reason} | {body}"
                print("ERR:", msg)
                errors.append(msg)
            except Exception as e:
                msg = f"{host} | {type(e).__name__}: {e}"
                print("ERR:", msg)
                errors.append(msg)
    raise RuntimeError(f"Failed to fetch {dataset}/{code}:\n" + "\n".join(errors))

def num(r, *keys):
    for k in keys:
        if k in r and r[k] not in (None, ""):
            return int(round(float(r[k])))
    return 0

def normalize(rows, kind):
    rows = sorted(rows, key=lambda r: r["report_date_as_yyyy_mm_dd"][:10])
    out = []
    prev = None
    for r in rows:
        dt = r["report_date_as_yyyy_mm_dd"][:10]
        oi = num(r, "open_interest_all")
        if kind == "tff":
            gs = [
                (num(r, "dealer_positions_long_all"), num(r, "dealer_positions_short_all")),
                (num(r, "asset_mgr_positions_long"), num(r, "asset_mgr_positions_short")),
                (num(r, "lev_money_positions_long"), num(r, "lev_money_positions_short")),
                (num(r, "other_rept_positions_long"), num(r, "other_rept_positions_short")),
                (num(r, "nonrept_positions_long_all"), num(r, "nonrept_positions_short_all")),
            ]
        else:
            gs = [
                (num(r, "prod_merc_positions_long"), num(r, "prod_merc_positions_short")),
                (num(r, "swap_positions_long_all"), num(r, "swap__positions_short_all", "swap_positions_short_all")),
                (num(r, "m_money_positions_long_all"), num(r, "m_money_positions_short_all")),
                (num(r, "other_rept_positions_long"), num(r, "other_rept_positions_short")),
                (num(r, "nonrept_positions_long_all"), num(r, "nonrept_positions_short_all")),
            ]
        groups = []
        for idx, (lg, sh) in enumerate(gs):
            net = lg - sh
            if prev:
                plg, psh = prev["raw"][idx]
                groups.append([lg - plg, sh - psh, net - (plg - psh), net])
            else:
                groups.append([None, None, None, net])
        oi_chg = oi - prev["oi"] if prev else None
        out.append({"d": dt, "oi": oi, "oiChg": oi_chg, "g": groups, "raw": gs})
        prev = out[-1]
    for item in out:
        item.pop("raw", None)
    return list(reversed(out))

bundle = {"updatedAt": datetime.now(timezone.utc).isoformat(), "data": {}}
for sym, (ds, code, kind) in SOURCES.items():
    print(f"Fetching {sym} ({ds}/{code})...")
    bundle["data"][sym] = normalize(fetch_cftc(ds, code), kind)

os.makedirs("data", exist_ok=True)
with open("data/cot_data.json", "w", encoding="utf-8") as f:
    json.dump(bundle, f, ensure_ascii=False, separators=(",", ":"))
print("Updated:", bundle["updatedAt"])

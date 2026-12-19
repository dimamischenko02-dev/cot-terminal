import os, json, urllib.request, urllib.parse
from datetime import datetime, timezone

SOURCES = {
    "EUR": ("gpe5-46if", "099741", "tff"),
    "GBP": ("gpe5-46if", "096742", "tff"),
    "XAU": ("72hh-3qpy", "088691", "disagg"),
}

def fetch_cftc(dataset, code, limit=320):
    params = urllib.parse.urlencode({
        "$where": f"cftc_contract_market_code='{code}'",
        "$order": "report_date_as_yyyy_mm_dd DESC",
        "$limit": limit,
    })
    for host in ("publicreporting.cftc.gov", "publicreportinghub.cftc.gov"):
        url = f"https://{host}/resource/{dataset}.json?{params}"
        req = urllib.request.Request(url, headers={"User-Agent": "COT-Matrix/2.0"})
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception:
            continue
    raise RuntimeError(f"Failed to fetch {dataset}/{code}")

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
    bundle["data"][sym] = normalize(fetch_cftc(ds, code), kind)

os.makedirs("data", exist_ok=True)
with open("data/cot_data.json", "w", encoding="utf-8") as f:
    json.dump(bundle, f, ensure_ascii=False, separators=(",", ":"))
print("Updated:", bundle["updatedAt"])

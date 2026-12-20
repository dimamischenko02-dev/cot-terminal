import os, io, re, csv, json, zipfile
import urllib.request, urllib.parse, urllib.error
from datetime import datetime, timezone

SOURCES = {
    "EUR": ("gpe5-46if", "099741", "tff"),
    "GBP": ("gpe5-46if", "096742", "tff"),
    "XAU": ("72hh-3qpy", "088691", "disagg"),
    "NDX": ("gpe5-46if", "209742", "tff"),
}

HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "*/*",
}

def norm_key(k):
    return re.sub(r"[^a-z0-9]+", "_", k.strip().lower()).strip("_")

def num(r, *keys):
    for k in keys:
        v = r.get(k)
        if v is None:
            continue
        s = str(v).strip().replace(",", "").replace(" ", "")
        if s in ("", "."):
            continue
        return int(round(float(s)))
    return 0

def get_date(r):
    d = str(r.get("report_date_as_yyyy_mm_dd") or "").strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}", d):
        return d[:10]
    d2 = re.sub(r"\D", "", str(r.get("as_of_date_in_form_yymmdd") or ""))
    if len(d2) == 6:
        return f"20{d2[:2]}-{d2[2:4]}-{d2[4:6]}"
    return None

def fetch_socrata(dataset, code, limit=320):
    where_enc = urllib.parse.quote(f"cftc_contract_market_code='{code}'", safe="=")
    q = f"$where={where_enc}&$order=report_date_as_yyyy_mm_dd%20DESC&$limit={limit}"
    errors = []
    for host in ("publicreporting.cftc.gov", "publicreportinghub.cftc.gov"):
        url = f"https://{host}/resource/{dataset}.json?{q}"
        req = urllib.request.Request(url, headers={**HEADERS, "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                if not isinstance(data, list) or not data:
                    raise ValueError("empty JSON")
                return [{norm_key(k): v for k, v in row.items() if k} for row in data]
        except urllib.error.HTTPError as e:
            msg = f"{host}: HTTP {e.code}"
            print("Socrata skip ->", msg)
            errors.append(msg)
        except Exception as e:
            msg = f"{host}: {type(e).__name__}: {e}"
            print("Socrata skip ->", msg)
            errors.append(msg)
    raise RuntimeError("; ".join(errors))

def load_zip_archive(kind, codes, years):
    tpl = (
        "https://www.cftc.gov/files/dea/history/fut_fin_txt_{y}.zip"
        if kind == "tff"
        else "https://www.cftc.gov/files/dea/history/fut_disagg_txt_{y}.zip"
    )
    out = {c: [] for c in codes}
    ok_years = 0
    for y in years:
        url = tpl.format(y=y)
        req = urllib.request.Request(url, headers=HEADERS)
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                blob = resp.read()
        except urllib.error.HTTPError as e:
            print(f"ZIP {kind} {y}: HTTP {e.code}")
            continue
        except Exception as e:
            print(f"ZIP {kind} {y}: {type(e).__name__}: {e}")
            continue

        with zipfile.ZipFile(io.BytesIO(blob)) as zf:
            names = [n for n in zf.namelist() if n.lower().endswith((".txt", ".csv"))]
            if not names:
                print(f"ZIP {kind} {y}: no txt/csv inside")
                continue
            raw_bytes = zf.read(names[0])

        try:
            text = raw_bytes.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = raw_bytes.decode("latin-1", errors="replace")

        reader = csv.DictReader(io.StringIO(text))
        matched = 0
        for row in reader:
            norm = {
                norm_key(k): (v.strip() if isinstance(v, str) else v)
                for k, v in row.items()
                if k
            }
            c = str(norm.get("cftc_contract_market_code") or "").strip().zfill(6)
            if c in out:
                out[c].append(norm)
                matched += 1
        ok_years += 1
        print(f"ZIP {kind} {y}: OK ({matched} rows)")

    if ok_years == 0:
        raise RuntimeError(f"All cftc.gov ZIP downloads failed for {kind}")
    return out

def normalize(rows, kind, limit=320):
    by_date = {}
    for r in rows:
        dt = get_date(r)
        if dt:
            by_date[dt] = r
    dates = sorted(by_date.keys())[-limit:]
    if not dates:
        raise RuntimeError("No valid dated rows found")

    out = []
    prev = None
    for dt in dates:
        r = by_date[dt]
        oi = num(r, "open_interest_all")
        if kind == "tff":
            gs = [
                (num(r, "dealer_positions_long_all", "dealer_positions_long"),
                 num(r, "dealer_positions_short_all", "dealer_positions_short")),
                (num(r, "asset_mgr_positions_long_all", "asset_mgr_positions_long"),
                 num(r, "asset_mgr_positions_short_all", "asset_mgr_positions_short")),
                (num(r, "lev_money_positions_long_all", "lev_money_positions_long"),
                 num(r, "lev_money_positions_short_all", "lev_money_positions_short")),
                (num(r, "other_rept_positions_long_all", "other_rept_positions_long"),
                 num(r, "other_rept_positions_short_all", "other_rept_positions_short")),
                (num(r, "nonrept_positions_long_all", "nonrept_positions_long"),
                 num(r, "nonrept_positions_short_all", "nonrept_positions_short")),
            ]
        else:
            gs = [
                (num(r, "prod_merc_positions_long_all", "prod_merc_positions_long"),
                 num(r, "prod_merc_positions_short_all", "prod_merc_positions_short")),
                (num(r, "swap_positions_long_all", "swap_positions_long"),
                 num(r, "swap_positions_short_all", "swap_positions_short")),
                (num(r, "m_money_positions_long_all", "m_money_positions_long"),
                 num(r, "m_money_positions_short_all", "m_money_positions_short")),
                (num(r, "other_rept_positions_long_all", "other_rept_positions_long"),
                 num(r, "other_rept_positions_short_all", "other_rept_positions_short")),
                (num(r, "nonrept_positions_long_all", "nonrept_positions_long"),
                 num(r, "nonrept_positions_short_all", "nonrept_positions_short")),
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

cur_year = datetime.now(timezone.utc).year
years = list(range(cur_year - 6, cur_year + 1))
zip_cache = {}
bundle = {"updatedAt": datetime.now(timezone.utc).isoformat(), "data": {}}

for sym, (ds, code, kind) in SOURCES.items():
    print(f"=== {sym} ({ds}/{code}) ===")
    src_used = "Socrata API"
    try:
        rows = fetch_socrata(ds, code)
    except Exception as e:
        print(f"{sym}: Socrata unavailable ({e}), falling back to cftc.gov ZIP...")
        src_used = "cftc.gov ZIP"
        if kind not in zip_cache:
            need_codes = {c for _, c, k in SOURCES.values() if k == kind}
            zip_cache[kind] = load_zip_archive(kind, need_codes, years)
        rows = zip_cache[kind][code]

    normalized = normalize(rows, kind)
    bundle["data"][sym] = normalized
    print(f"{sym}: OK -> {len(normalized)} rows ({normalized[-1]['d']} .. {normalized[0]['d']}) via {src_used}")

os.makedirs("data", exist_ok=True)
with open("data/cot_data.json", "w", encoding="utf-8") as f:
    json.dump(bundle, f, ensure_ascii=False, separators=(",", ":"))
print("Updated:", bundle["updatedAt"])

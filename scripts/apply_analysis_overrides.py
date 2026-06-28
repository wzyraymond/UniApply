import json
import pathlib
import re
import sys
import unicodedata
from datetime import datetime, timezone

LOC = "\u6240\u5728\u5730"

KEY_HIGH = "\u6700\u9ad8"
KEY_LOW = "\u6700\u4f4e"
KEY_HUM = "\u6e7f\u5ea6"
KEY_CLI_TYPE = "\u6c14\u5019\u7c7b\u578b"
KEY_POP = "\u4eba\u53e3"
KEY_GDP = "\u4eba\u5747GDP"
KEY_IND = "\u4f18\u52bf\u4ea7\u4e1a"
KEY_COMP = "\u5f3a\u52bf\u4f01\u4e1a"
KEY_TUITION = "\u5b66\u8d39\u533a\u95f4"
KEY_SCHOOL_POP = "\u5b66\u6821\u4eba\u6570"
KEY_RATIO = "\u5e08\u751f\u6bd4"
KEY_NOBEL = "\u8bfa\u5956\u4eba\u6570"
KEY_CN_SHARE = "\u4e2d\u56fd\u5b66\u751f\u5360\u6bd4"
KEY_MAJORS = "\u4f18\u52bf\u4e13\u4e1a"

SPR = "\u6625"
SUM = "\u590f"
AUT = "\u79cb"
WIN = "\u51ac"

CURRENCY_RATES_TO_USD = {
    "USD": 1.0,
    "GBP": 1.28,
    "HKD": 0.128,
    "AUD": 0.66,
    "EUR": 1.08,
    "CNY": 0.14,
}


def normalize_text_space(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def strip_parenthetical(s: str) -> str:
    return re.split(r"[（(]", s, maxsplit=1)[0].strip()


def prepare_numeric_text(s: str) -> str:
    x = s
    x = x.replace(",", "")
    x = x.replace("−", "-").replace("～", "-").replace("~", "-").replace("—", "-").replace("–", "-")
    x = re.sub(r"(?<=\d)\s*-\s*(?=[\$£€]?\d)", " to ", x)
    return x


def extract_numbers(s: str):
    x = prepare_numeric_text(s)
    return [float(n) for n in re.findall(r"[-+]?\d+(?:\.\d+)?", x)]


def avg_two(nums):
    if len(nums) >= 2:
        return (nums[0] + nums[1]) / 2.0
    return nums[0] if nums else None


def parse_temperature(line: str, mode: str):
    seg = strip_parenthetical(line)
    nums = extract_numbers(seg)
    if not nums:
        return None
    if len(nums) >= 2:
        return int(round(max(nums[:2]) if mode == "high" else min(nums[:2])))
    return int(round(nums[0]))


def parse_humidity(line: str):
    seg = strip_parenthetical(line)
    nums = extract_numbers(seg)
    if not nums:
        return None
    value = (nums[0] + nums[1]) / 2.0 if len(nums) >= 2 else nums[0]
    return int(round(max(20, min(95, value))))


def parse_seasons(line: str):
    pattern = rf"{SPR}[^0-9-]*(-?\d+)\s*%?.*?{SUM}[^0-9-]*(-?\d+)\s*%?.*?{AUT}[^0-9-]*(-?\d+)\s*%?.*?{WIN}[^0-9-]*(-?\d+)\s*%?"
    m = re.search(pattern, line)
    if not m:
        return None
    values = [max(0, int(m.group(i))) for i in range(1, 5)]
    total = sum(values)
    if total <= 0:
        return None
    scaled = [max(1, int(round(v * 100 / total))) for v in values]
    diff = 100 - sum(scaled)
    while diff != 0:
        idx = scaled.index(max(scaled))
        scaled[idx] += 1 if diff > 0 else -1
        diff = 100 - sum(scaled)
    return {"spring": scaled[0], "summer": scaled[1], "autumn": scaled[2], "winter": scaled[3]}


def parse_population(line: str):
    seg = strip_parenthetical(line)
    unit = 1
    if "\u4ebf" in seg:
        unit = 100000000
    elif "\u4e07" in seg:
        unit = 10000
    elif "\u5343" in seg:
        unit = 1000

    nums = extract_numbers(seg)
    if not nums:
        return None

    val = avg_two(nums) if len(nums) >= 2 else nums[0]
    return int(round(max(0, val * unit)))


def detect_currency(line: str):
    upper = line.upper()
    if "HKD" in upper or "\u6e2f\u5e01" in line:
        return "HKD"
    if "AUD" in upper:
        return "AUD"
    if "GBP" in upper or "£" in line or "\u82f1\u9551" in line:
        return "GBP"
    if "EUR" in upper or "€" in line or "\u6b27\u5143" in line:
        return "EUR"
    if "CNY" in upper or "RMB" in upper or "\u4eba\u6c11\u5e01" in line:
        return "CNY"
    if "$" in line or "USD" in upper:
        return "USD"
    return None


def parse_money_range_usd(line: str):
    raw = re.sub(r"20\d{2}\s*[-–]\s*20\d{2}", "", line)
    raw = re.sub(r"20\d{2}", "", raw)

    if "\u65e0\u5b66\u8d39" in raw:
        nums = extract_numbers(raw)
        if nums:
            n = nums[0]
            if "\u5b66\u671f" in raw:
                n *= 2
            currency = detect_currency(raw) or "EUR"
            usd = n * CURRENCY_RATES_TO_USD.get(currency, 1.0)
            return [int(round(max(200, usd * 0.8))), int(round(max(300, usd * 1.2)))]
        return [500, 2500]

    seg = strip_parenthetical(raw)
    nums = extract_numbers(seg)
    if not nums:
        return None

    currency = detect_currency(seg) or detect_currency(raw) or "USD"
    rate = CURRENCY_RATES_TO_USD.get(currency, 1.0)

    if len(nums) >= 2:
        lo, hi = nums[0], nums[1]
        low, high = min(lo, hi), max(lo, hi)
    else:
        n = nums[0]
        low, high = n * 0.85, n * 1.15

    return [int(round(max(0, low * rate))), int(round(max(1, high * rate)))]


def parse_ratio(line: str):
    seg = strip_parenthetical(line)
    left = seg.split(":", 1)[0]
    nums = extract_numbers(left)
    if not nums:
        return None
    if len(nums) >= 2 and abs(nums[0] - nums[1]) <= 20:
        return (nums[0] + nums[1]) / 2.0
    return nums[0]


def parse_nobel(line: str):
    seg = strip_parenthetical(line)
    nums = extract_numbers(seg)
    if nums:
        return int(round(max(nums)))
    return None


def parse_chinese_share(line: str, fallback: int):
    nums_percent = [float(x) for x in re.findall(r"(\d+(?:\.\d+)?)\s*%", line)]
    if nums_percent:
        val = avg_two(nums_percent)
        if val is not None:
            est = val * 0.45 if "\u56fd\u9645\u751f" in line else val
            return int(round(max(2, min(40, est))))

    if "\u5f88\u9ad8" in line:
        return 28
    if "\u663e\u8457" in line:
        return 24
    if "\u8f83\u9ad8" in line:
        return 20
    if "\u4e3b\u8981\u6765\u6e90\u56fd" in line:
        return 22
    if "\u4e2d\u7b49" in line:
        return 14
    if "\u8f83\u4f4e" in line:
        return 8
    if "\u672c\u571f\u4e3a\u4e3b" in line:
        return 5
    if "\u8f83\u5c11" in line:
        return 6
    return fallback


def split_list(value: str):
    s = normalize_text_space(value)
    s = re.sub(r"\s+/\s+", ",", s)
    parts = re.split(r"[、，,；;]+", s)
    out = []
    seen = set()
    for p in parts:
        item = p.strip().strip(".")
        if not item:
            continue
        key = item.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(item)
    return out


def parse_industries(line: str):
    seg = strip_parenthetical(line)
    payload = seg.split("：", 1)[-1] if "：" in seg else seg
    return split_list(payload)


def parse_companies(line: str):
    seg = strip_parenthetical(line)
    payload = seg.split("：", 1)[-1] if "：" in seg else seg
    return split_list(payload)


def parse_majors(line: str):
    seg = strip_parenthetical(line)
    payload = seg.split("：", 1)[-1] if "：" in seg else seg
    return split_list(payload)


def climate_bucket(climate_text: str, high: int | None, low: int | None, fallback: str):
    t = climate_text
    if "\u4e9a\u70ed\u5e26" in t:
        return "warm"
    if "\u70ed\u5e26" in t:
        return "hot"
    if "\u5730\u4e2d\u6d77" in t:
        return "warm"
    if "\u6e29\u5e26\u6d77\u6d0b" in t:
        return "mild"
    if "\u6e29\u5e26\u5927\u9646" in t:
        return "mild"

    if high is not None and low is not None:
        annual_hint = (high + low) / 2.0
        if annual_hint < 8:
            return "cold"
        if annual_hint < 16:
            return "mild"
        if annual_hint < 24:
            return "warm"
        return "hot"

    return fallback


def weather_score(high: int, low: int, hum: int):
    mean = (high + low) / 2.0
    score = 100
    score -= abs(mean - 19) * 2.0
    score -= max(0, high - 33) * 1.2
    score -= max(0, -low - 8) * 1.1
    score -= abs(hum - 60) * 0.25
    return int(round(max(45, min(95, score))))


def normalize_name(name: str) -> str:
    s = unicodedata.normalize("NFKD", name)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower()
    s = s.replace("&", " and ")
    s = s.replace("université", "universite")
    s = re.sub(r"\([^)]*\)", " ", s)

    # Remove trailing abbreviations after comma (e.g. ", UCL", ", TUM"), so
    # "University of Munich, LMU" canonicalizes to "university of munich".
    s = re.sub(r",\s*(ucl|ucsf|ucsd|ucla|hku|anu|epfl|snu|tum|lmu|caltech|nyu)\b", "", s)

    exact_alias = {
        "ucl": "university college london",
        "ucsf": "university of california san francisco",
        "ucsd": "university of california san diego",
        "ucla": "university of california los angeles",
        "hku": "university of hong kong",
        "anu": "australian national university",
        "epfl": "ecole polytechnique federale de lausanne",
        "snu": "seoul national university",
        "tum": "technical university of munich",
        "lmu": "university of munich",
        "caltech": "california institute of technology",
        "nyu": "new york university",
        "psl": "universite psl",
    }
    stripped = s.strip()
    if stripped in exact_alias:
        s = exact_alias[stripped]

    s = re.sub(r"\bpsl\b", "universite psl", s)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def parse_records(lines: list[str]):
    headers = []
    for i, raw in enumerate(lines):
        s = raw.strip()
        m = re.match(r"^(\d+)\.\s+", s)
        if not m:
            continue
        if f" - {LOC}" not in s:
            continue
        idx = int(m.group(1))
        if idx < 1 or idx > 152:
            continue
        headers.append((idx, i, s))

    last_by_idx = {}
    for idx, i, s in headers:
        last_by_idx[idx] = (i, s)

    starts = sorted([(idx, v[0], v[1]) for idx, v in last_by_idx.items()], key=lambda x: x[1])
    records = []
    for k, (idx, start_line, header) in enumerate(starts):
        end_line = starts[k + 1][1] if k + 1 < len(starts) else len(lines)
        block = [ln.strip() for ln in lines[start_line:end_line] if ln.strip()]

        left = header.split(f" - {LOC}", 1)[0]
        title = left.split(".", 1)[1].strip()
        m_title = re.match(r"^(.*?)\s*\((.*?)\)\s*$", title)
        if m_title:
            zh_name = m_title.group(1).strip()
            en_name = m_title.group(2).strip()
        else:
            zh_name = title
            en_name = title

        rec = {
            "idx": idx,
            "zh_name": zh_name,
            "en_name": en_name,
            "high": None,
            "low": None,
            "humidity": None,
            "climate_type": "",
            "seasons": None,
            "city_population": None,
            "gdp": None,
            "industries": None,
            "companies": None,
            "tuition_usd": None,
            "school_population": None,
            "ratio": None,
            "nobel": None,
            "cn_share_text": "",
            "majors": None,
        }

        for line in block[1:]:
            if line.startswith(KEY_HIGH):
                rec["high"] = parse_temperature(line, "high")
            elif line.startswith(KEY_LOW):
                rec["low"] = parse_temperature(line, "low")
            elif line.startswith(KEY_HUM):
                rec["humidity"] = parse_humidity(line)
            elif line.startswith(KEY_CLI_TYPE):
                rec["climate_type"] = line.split("：", 1)[-1].strip() if "：" in line else line
            elif SPR in line and SUM in line and AUT in line and WIN in line and "%" in line:
                seasons = parse_seasons(line)
                if seasons:
                    rec["seasons"] = seasons
            elif line.startswith(KEY_POP):
                rec["city_population"] = parse_population(line)
            elif line.startswith(KEY_GDP):
                gdp_range = parse_money_range_usd(line)
                if gdp_range:
                    rec["gdp"] = int(round((gdp_range[0] + gdp_range[1]) / 2))
            elif line.startswith(KEY_IND):
                inds = parse_industries(line)
                if inds:
                    rec["industries"] = inds
            elif line.startswith(KEY_COMP):
                comps = parse_companies(line)
                if comps:
                    rec["companies"] = comps
            elif line.startswith(KEY_TUITION):
                t = parse_money_range_usd(line)
                if t:
                    rec["tuition_usd"] = t
            elif line.startswith(KEY_SCHOOL_POP):
                rec["school_population"] = parse_population(line)
            elif line.startswith(KEY_RATIO):
                ratio = parse_ratio(line)
                if ratio is not None:
                    rec["ratio"] = ratio
            elif line.startswith(KEY_NOBEL):
                n = parse_nobel(line)
                if n is not None:
                    rec["nobel"] = n
            elif line.startswith(KEY_CN_SHARE):
                rec["cn_share_text"] = line
            elif line.startswith(KEY_MAJORS):
                majors = parse_majors(line)
                if majors:
                    rec["majors"] = majors

        records.append(rec)

    return records


def main():
    if len(sys.argv) < 3:
        print("Usage: python apply_analysis_overrides.py <analysis.txt> <universities.json>")
        raise SystemExit(1)

    analysis_path = pathlib.Path(sys.argv[1])
    data_path = pathlib.Path(sys.argv[2])

    text = analysis_path.read_text(encoding="utf-8")
    data = json.loads(data_path.read_text(encoding="utf-8"))
    records = parse_records(text.splitlines())

    records_by_norm = {normalize_name(r["en_name"]): r for r in records}

    matched = 0
    unmatched_dataset = []
    used_norm_keys = set()

    for u in data.get("universities", []):
        nk = normalize_name(u.get("name", ""))
        rec = records_by_norm.get(nk)

        if rec is None:
            for rk, rv in records_by_norm.items():
                if rk in nk or nk in rk:
                    rec = rv
                    break

        if rec is None:
            unmatched_dataset.append(u.get("name", ""))
            continue

        matched += 1
        used_norm_keys.add(normalize_name(rec["en_name"]))

        if rec["zh_name"]:
            u["nameZh"] = rec["zh_name"]

        high = rec["high"] if rec["high"] is not None else u.get("weather", {}).get("highC")
        low = rec["low"] if rec["low"] is not None else u.get("weather", {}).get("lowC")
        hum = rec["humidity"] if rec["humidity"] is not None else u.get("weather", {}).get("humidity")

        if high is not None and low is not None and hum is not None:
            u.setdefault("weather", {})
            u["weather"]["highC"] = int(high)
            u["weather"]["lowC"] = int(low)
            u["weather"]["humidity"] = int(hum)

            bucket = climate_bucket(rec.get("climate_type", ""), int(high), int(low), u.get("climate", "mild"))
            u["climate"] = bucket
            u["weather"]["type"] = bucket
            if isinstance(u.get("metrics"), dict):
                u["metrics"]["weather"] = weather_score(int(high), int(low), int(hum))

        if rec["seasons"]:
            u["seasons"] = rec["seasons"]

        if rec["city_population"] is not None:
            u["cityPopulation"] = int(rec["city_population"])

        if rec["gdp"] is not None:
            u["gdpPerCapitaUsd"] = int(rec["gdp"])

        if rec["industries"]:
            u["cityIndustries"] = rec["industries"]

        if rec["companies"]:
            u["localCompanies"] = rec["companies"]

        if rec["tuition_usd"]:
            lo, hi = rec["tuition_usd"]
            if lo > hi:
                lo, hi = hi, lo
            u["tuitionUsd"] = [int(lo), int(hi)]

        if rec["school_population"] is not None:
            u["schoolPopulation"] = int(rec["school_population"])

        if rec["ratio"] is not None:
            u["studentFacultyRatio"] = max(1, int(round(rec["ratio"])))

        if rec["nobel"] is not None:
            u["nobelLaureates"] = int(rec["nobel"])

        if rec["cn_share_text"]:
            fallback = int(u.get("chineseStudentShare", 12))
            u["chineseStudentShare"] = parse_chinese_share(rec["cn_share_text"], fallback)

        if rec["majors"]:
            u["strongMajors"] = rec["majors"]

        aliases = [
            *(u.get("searchAliases") or []),
            u.get("name", ""),
            u.get("nameZh", ""),
            rec.get("en_name", ""),
            rec.get("zh_name", ""),
            u.get("shortName", ""),
        ]
        out_aliases = []
        seen = set()
        for a in aliases:
            t = str(a).strip()
            if not t:
                continue
            k = t.lower()
            if k in seen:
                continue
            seen.add(k)
            out_aliases.append(t)
        u["searchAliases"] = out_aliases

    unused_records = [r for r in records if normalize_name(r["en_name"]) not in used_norm_keys]

    meta = data.setdefault("metadata", {})
    notes = meta.get("notes") or []
    if not isinstance(notes, list):
        notes = [str(notes)]
    notes = [n for n in notes if "analysis.txt" not in str(n).lower()]
    notes.append("Imported and normalized school profile fields from local analysis.txt on 2026-04-06.")
    meta["notes"] = notes
    meta["generatedAt"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    meta["count"] = len(data.get("universities", []))

    data_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"Parsed records: {len(records)}")
    print(f"Matched universities: {matched}/{len(data.get('universities', []))}")
    print(f"Unmatched universities in dataset: {len(unmatched_dataset)}")
    for n in unmatched_dataset:
        print(f" - {n}")
    print(f"Unused parsed records: {len(unused_records)}")
    for r in unused_records[:10]:
        print(f" - #{r['idx']} {r['en_name']}")


if __name__ == "__main__":
    main()

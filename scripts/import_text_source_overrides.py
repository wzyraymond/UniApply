import argparse
import json
import pathlib
import re
import unicodedata
from datetime import datetime, timezone
from difflib import SequenceMatcher


HEADER_RE = re.compile(r"^(\d+)\.\s+(.*?)\s*\((.*?)\)\s*$")
NUMBERED_RE = re.compile(r"^\d+\.\s+")
WHITESPACE_RE = re.compile(r"\s+")
NON_LOOKUP_RE = re.compile(r"[^0-9a-z\u4e00-\u9fff]+")
PAREN_RE = re.compile(r"[\(（][^\)）]*[\)）]")
YEAR_RANGE_RE = re.compile(r"20\d{2}\s*[-–]\s*(?:20)?\d{2}")
NUMBER_RE = re.compile(r"[-+]?\d+(?:,\d{3})*(?:\.\d+)?")
PERCENT_RE = re.compile(r"(\d+(?:\.\d+)?)\s*%")

HEADER_SKIP_MARKERS = (
    "\u518d\u6b21\u786e\u8ba4",
    "\u8865\u5145",
    "\u66f4\u6b63",
    "\u8df3\u8fc7",
    "\u8bf4\u660e",
    "\u597d\u7684",
    "\u63a8\u8fdb",
    "\u5f55\u5165",
    "->",
)

FIELD_CITY = "\u57ce\u5e02\u53ca\u4eba\u53e3"
FIELD_GDP = "\u57ce\u5e02\u4eba\u5747 GDP"
FIELD_DEVELOPMENT = "\u53d1\u8fbe\u5ea6"
FIELD_INDUSTRIES = "\u4f18\u52bf\u4ea7\u4e1a"
FIELD_COMPANIES = "\u5f3a\u52bf\u4f01\u4e1a"
FIELD_TUITION_RANGE = "\u5b66\u8d39\u533a\u95f4"
FIELD_TUITION = "\u5b66\u8d39"
FIELD_SCHOOL_POP = "\u5b66\u6821\u4eba\u6570"
FIELD_RATIO = "\u5e08\u751f\u6bd4"
FIELD_NOBEL = "\u8bfa\u8d1d\u5c14\u5956\u4eba\u6570"
FIELD_ADMISSION = "\u5f55\u53d6\u96be\u5ea6"
FIELD_CN_SHARE = "\u4e2d\u56fd\u7559\u5b66\u751f\u5360\u6bd4"
FIELD_FRIENDLY = "\u53cb\u597d\u5ea6"
FIELD_MAJORS = "\u4f18\u52bf\u4e13\u4e1a"

CURRENCY_RATES_TO_USD = {
    "USD": 1.0,
    "EUR": 1.08,
    "GBP": 1.28,
    "AUD": 0.66,
    "CAD": 0.74,
    "SGD": 0.74,
    "HKD": 0.128,
    "CNY": 0.14,
    "TWD": 0.031,
    "JPY": 0.0067,
    "KRW": 0.00074,
}

COUNTRY_NAME_TO_CODE = {
    "usa": "USA",
    "us": "USA",
    "united states": "USA",
    "uk": "GBR",
    "united kingdom": "GBR",
    "england": "GBR",
    "australia": "AUS",
    "canada": "CAN",
    "china": "CHN",
    "hong kong": "HKG",
    "taiwan": "TWN",
    "singapore": "SGP",
    "japan": "JPN",
    "south korea": "KOR",
    "korea": "KOR",
    "france": "FRA",
    "germany": "DEU",
    "spain": "ESP",
    "switzerland": "CHE",
    "netherlands": "NLD",
    "denmark": "DNK",
    "sweden": "SWE",
    "ireland": "IRL",
    "new zealand": "NZL",
    "belgium": "BEL",
    "italy": "ITA",
    "qatar": "QAT",
    "uae": "ARE",
    "united arab emirates": "ARE",
    "saudi arabia": "SAU",
    "malaysia": "MYS",
    "turkey": "TUR",
    "greece": "GRC",
    "thailand": "THA",
    "indonesia": "IDN",
    "finland": "FIN",
    "norway": "NOR",
    "austria": "AUT",
    "portugal": "PRT",
    "hungary": "HUN",
    "poland": "POL",
    "czech republic": "CZE",
    "czechia": "CZE",
    "israel": "ISR",
    "mexico": "MEX",
}

KNOWN_COUNTRY_SUFFIXES = sorted(
    COUNTRY_NAME_TO_CODE.keys(),
    key=len,
    reverse=True,
)

EXTRA_NAME_VARIANTS = {
    "hbku": ["hamad bin khalifa university"],
    "hbku qatar": ["hamad bin khalifa university"],
    "kaust": ["king abdullah university of science and technology"],
    "kaust saudi arabia": ["king abdullah university of science and technology"],
    "kaist": ["korea advanced institute of science and technology"],
    "kaist south korea": ["korea advanced institute of science and technology"],
    "lshtm": ["london school of hygiene and tropical medicine"],
    "lshtm uk": ["london school of hygiene and tropical medicine"],
    "nycu": ["national yang ming chiao tung university"],
    "nycu taiwan": ["national yang ming chiao tung university"],
    "nthu": ["national tsing hua university"],
    "nthu taiwan": ["national tsing hua university"],
    "ntust": ["national taiwan university of science and technology", "taiwan tech"],
    "taiwan tech": ["national taiwan university of science and technology"],
    "taiwan tech ntust": ["national taiwan university of science and technology"],
    "sutd": ["singapore university of technology and design"],
    "postech": ["pohang university of science and technology"],
    "postech south korea": ["pohang university of science and technology"],
    "unist": ["ulsan national institute of science and technology"],
    "unist south korea": ["ulsan national institute of science and technology"],
    "cal poly slo": ["cal poly san luis obispo", "california polytechnic state university san luis obispo"],
    "cal state la": ["california state university los angeles"],
    "unc chapel hill": ["university of north carolina at chapel hill", "university of north carolina chapel hill"],
    "unc charlotte": ["university of north carolina charlotte", "university of north carolina - charlotte"],
    "unc greensboro": ["university of north carolina greensboro"],
    "washington university in st louis": ["washington university"],
    "washington university st louis": ["washington university"],
    "washington university in saint louis": ["washington university"],
    "iu indianapolis": ["indiana university indianapolis"],
    "um": ["universiti malaya"],
    "university of macau um": ["university of macau"],
    "nus": ["national university of singapore"],
    "cuhk": ["chinese university of hong kong"],
    "cityu": ["city university of hong kong"],
    "hkbu": ["hong kong baptist university"],
    "hkmu": ["hong kong metropolitan university"],
    "polyu": ["hong kong polytechnic university"],
    "hksyu": ["hong kong shue yan university"],
    "hkapa": ["hong kong academy for performing arts"],
    "hust": ["huazhong university of science and technology"],
    "hku": ["university of hong kong"],
    "the university of hong kong hku": ["university of hong kong"],
    "hkust": ["hong kong university of science and technology"],
    "ecnu": ["east china normal university"],
    "dcu": ["dublin city university"],
    "epfl": ["ecole polytechnique federale de lausanne"],
    "adu": ["abu dhabi university"],
    "dsu": ["delaware state university"],
    "iit": ["illinois institute of technology"],
    "isu": ["iowa state university"],
    "nau": ["northern arizona university"],
    "osu": ["oklahoma state university"],
    "ucas": ["university of chinese academy of sciences"],
    "university of chinese academy of sciences cas": ["university of chinese academy of sciences"],
    "ustc": ["university of science and technology of china"],
    "university of science and technology of china cas": ["university of science and technology of china"],
    "uestc": ["university of electronic science and technology of china"],
    "hkust": ["hong kong university of science and technology"],
    "ut austin": ["university of texas austin", "university of texas at austin"],
    "ut arlington": ["university of texas arlington", "university of texas at arlington"],
    "ut knoxville": ["university of tennessee knoxville", "university of tennessee"],
    "uthealth houston": ["university of texas health science center houston"],
    "ut health san antonio": ["university of texas health science center at san antonio"],
    "utmb": ["university of texas medical branch galveston"],
    "ou health sciences center": ["university of oklahoma health sciences center"],
    "uc merced": ["university of california merced"],
    "rmit university": ["royal melbourne institute of technology"],
    "uclouvain": ["universite catholique louvain"],
    "radboud university": ["radboud university nijmegen"],
    "lse": ["london school economics and political science", "the london school of economics and political science"],
    "ntnu": ["norwegian university of science and technology"],
    "ntnu taiwan": ["national taiwan normal university"],
    "ncu": ["national central university"],
    "csu fullerton": ["california state university fullerton"],
    "csu los angeles": ["california state university los angeles"],
    "kth royal institute of technology": ["royal institute of technology"],
    "kth": ["royal institute of technology"],
    "khalifa university": ["khalifa university of science and technology"],
    "queen mary university of london": ["queen mary university london"],
    "sapienza university of rome": ["sapienza university rome"],
    "university of tubingen": ["eberhard karls university of tubingen"],
    "psau": ["prince sattam bin abdulaziz university"],
    "up manila": ["university of the philippines manila"],
    "suny upstate medical": ["state university of new york suny upstate medical center"],
    "uab": ["university of alabama birmingham"],
    "university of colorado anschutz": ["university of colorado anschutz medical campus"],
    "university of southern denmark": ["university of southern denmark"],
    "southern denmark university": ["university of southern denmark"],
    "unisq": ["university of southern queensland"],
    "university of south carolina": ["university of south carolina columbia"],
    "cu denver": ["university of colorado denver"],
    "umass worcester": ["university of massachusetts worcester"],
    "thomas jefferson university": ["thomas jefferson university"],
    "uthsc": ["university of tennessee health science center"],
}

GENERIC_LOCATION_MARKERS = (
    "\u591a\u6821\u533a",
    "\u4ee5",
    "\u4f8b",
    "\u4e3b\u6821\u533a",
    "\u5206\u6821",
)

ADMISSION_BASE_SCORES = [
    ("\u5dc5\u5cf0\u7ea7", 96),
    ("\u9876\u5c16\u7ea7", 94),
    ("\u6781\u9ad8", 90),
    ("\u5f88\u9ad8", 84),
    ("\u9ad8", 80),
    ("\u8f83\u9ad8", 74),
    ("\u4e2d\u9ad8", 70),
    ("\u4e2d\u7b49\u504f\u4e0a", 66),
    ("\u4e2d\u7b49", 60),
    ("\u4e2d\u7b49\u504f\u4e0b", 54),
    ("\u8f83\u4f4e", 48),
    ("\u4f4e", 45),
]


def load_json(path: pathlib.Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: pathlib.Path, payload):
    path.write_text(f"{json.dumps(payload, ensure_ascii=False, indent=2)}\n", encoding="utf-8")


def normalize_lookup(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", str(text or ""))
    normalized = "".join(ch for ch in normalized if not unicodedata.combining(ch))
    normalized = normalized.lower().replace("&", " and ")
    normalized = normalized.replace("’", "").replace("'", "").replace("`", "")
    normalized = normalized.replace("université", "universite")
    normalized = normalized.replace("st.", "saint")
    normalized = normalized.replace("-", " ")
    normalized = NON_LOOKUP_RE.sub(" ", normalized)
    normalized = WHITESPACE_RE.sub(" ", normalized).strip()
    normalized = re.sub(r"^the\s+", "", normalized)
    return normalized


def normalize_space(text: str) -> str:
    return WHITESPACE_RE.sub(" ", str(text or "")).strip()


def strip_parenthetical(text: str) -> str:
    return normalize_space(PAREN_RE.sub(" ", str(text or "")))


def dedupe_preserve(values):
    result = []
    seen = set()
    for value in values:
        text = normalize_space(value)
        if not text:
            continue
        key = text.lower()
        if key in seen:
            continue
        seen.add(key)
        result.append(text)
    return result


def is_matchable_key(key: str) -> bool:
    if not key:
        return False
    if any("\u4e00" <= ch <= "\u9fff" for ch in key):
        return len(key) >= 2
    compact = key.replace(" ", "")
    return len(compact) >= 4


def extract_numbers(text: str):
    return [float(token.replace(",", "")) for token in NUMBER_RE.findall(str(text or ""))]


def extract_percentages(text: str):
    return [float(token) for token in PERCENT_RE.findall(str(text or ""))]


def money_unit_multiplier(text: str) -> float:
    segment = str(text or "")
    if "\u4ebf" in segment:
        return 100000000.0
    if "\u4e07" in segment:
        return 10000.0
    if "\u5343" in segment:
        return 1000.0
    return 1.0


def population_unit_multiplier(text: str) -> float:
    return money_unit_multiplier(text)


def detect_currency(text: str) -> str | None:
    raw = str(text or "")
    upper = raw.upper()
    if "USD" in upper or "$" in raw or "\u7f8e\u5143" in raw:
        return "USD"
    if "EUR" in upper or "\u20ac" in raw or "\u6b27\u5143" in raw:
        return "EUR"
    if "GBP" in upper or "\u00a3" in raw or "\u82f1\u9551" in raw:
        return "GBP"
    if "AUD" in upper or "\u6fb3\u5143" in raw:
        return "AUD"
    if "CAD" in upper or "\u52a0\u5143" in raw:
        return "CAD"
    if "SGD" in upper or "\u65b0\u5e01" in raw or "\u65b0\u52a0\u5761\u5143" in raw:
        return "SGD"
    if "HKD" in upper or "\u6e2f\u5e01" in raw:
        return "HKD"
    if "TWD" in upper or "\u65b0\u53f0\u5e01" in raw or "\u53f0\u5e01" in raw:
        return "TWD"
    if "JPY" in upper or "\u65e5\u5143" in raw:
        return "JPY"
    if "KRW" in upper or "\u97e9\u5143" in raw:
        return "KRW"
    if "CNY" in upper or "RMB" in upper or "\u4eba\u6c11\u5e01" in raw:
        return "CNY"
    if "\u5143/\u5e74" in raw or "\u5143/\u5b66\u5e74" in raw:
        return "CNY"
    return None


def parse_population(text: str) -> int | None:
    if not text:
        return None
    numbers = extract_numbers(strip_parenthetical(text))
    if not numbers:
        return None
    return int(round(numbers[0] * population_unit_multiplier(text)))


def parse_money_range_usd(text: str) -> list[int] | None:
    raw = YEAR_RANGE_RE.sub("", str(text or ""))
    if "\u5168\u514d" in raw or "\u514d\u5b66\u8d39" in raw or "\u65e0\u5b66\u8d39" in raw:
        return [0, 0]
    stripped = strip_parenthetical(raw)
    numbers = extract_numbers(stripped)
    if not numbers:
        return None
    multiplier = money_unit_multiplier(raw)
    values = [number * multiplier for number in numbers[:2]]
    if len(values) == 1:
        values = [values[0], values[0]]
    low, high = min(values), max(values)
    currency = detect_currency(stripped) or detect_currency(raw) or "USD"
    rate = CURRENCY_RATES_TO_USD.get(currency, 1.0)
    return [int(round(low * rate)), int(round(high * rate))]


def parse_money_value_usd(text: str) -> int | None:
    values = parse_money_range_usd(text)
    if not values:
        return None
    return int(round((values[0] + values[1]) / 2))


def parse_percent_score(text: str) -> int | None:
    values = extract_percentages(text)
    if values:
        return int(round(values[0]))
    return None


def parse_chinese_share(text: str) -> float | None:
    values = extract_percentages(text)
    if values:
        return values[0]
    return None


def parse_ratio(text: str) -> int | None:
    numbers = extract_numbers(text)
    if not numbers:
        return None
    if len(numbers) >= 2:
        return int(round(max(numbers[0], numbers[1])))
    return int(round(numbers[0]))


def parse_nobel(text: str) -> int | None:
    numbers = extract_numbers(text)
    if not numbers:
        return None
    return int(round(numbers[0]))


def split_list(text: str) -> list[str]:
    payload = normalize_space(text.split("\uff1a", 1)[-1] if "\uff1a" in text else text)
    items = []
    current = []
    depth = 0
    for ch in payload:
        if ch in "(\uff08[":
            depth += 1
        elif ch in ")\uff09]" and depth > 0:
            depth -= 1
        if depth == 0 and ch in "\u3001\uff0c,;\uff1b":
            item = normalize_space("".join(current))
            if item:
                items.append(item)
            current = []
            continue
        current.append(ch)
    tail = normalize_space("".join(current))
    if tail:
        items.append(tail)
    return dedupe_preserve(items)


def strip_known_country_suffix(text: str) -> str:
    normalized = normalize_lookup(text)
    for suffix in KNOWN_COUNTRY_SUFFIXES:
        if normalized == suffix:
            return ""
        if normalized.endswith(f" {suffix}"):
            return normalized[: -len(suffix)].strip()
    return normalized


def expand_name_variants(name: str) -> list[str]:
    raw = normalize_space(name)
    if not raw:
        return []
    variants = [raw, strip_parenthetical(raw), raw.replace(" - ", " "), raw.replace("/", " ")]
    if "/" in raw:
        variants.extend(segment.strip() for segment in raw.split("/") if segment.strip())
    if "," in raw:
        parts = [segment.strip() for segment in raw.split(",") if segment.strip()]
        if parts:
            variants.append(parts[0])
            if len(parts) > 1:
                variants.append(", ".join(parts[:-1]))
                variants.extend(parts[1:])
    normalized_variants = []
    seen = set()
    for variant in variants:
        if not variant:
            continue
        key = normalize_lookup(variant)
        if key and key not in seen:
            seen.add(key)
            normalized_variants.append(variant)
        stripped = strip_known_country_suffix(variant)
        if stripped and stripped not in seen:
            seen.add(stripped)
            normalized_variants.append(stripped)
    extra = []
    for variant in list(normalized_variants):
        key = normalize_lookup(variant)
        extra.extend(EXTRA_NAME_VARIANTS.get(key, []))
    return dedupe_preserve(normalized_variants + extra)


def parse_city_line(text: str) -> dict:
    payload = normalize_space(text.split("\uff1a", 1)[-1] if "\uff1a" in text else text)
    match = re.match(r"^(.*?)(?:\s*[\(（](.*?)[\)）])?\s*[，,]\s*(.*)$", payload)
    if not match:
        return {
            "city_zh": None,
            "location_en": None,
            "country_code": None,
            "city_population": parse_population(payload),
        }
    city_zh = normalize_space(match.group(1))
    location_en = normalize_space(match.group(2))
    country_code = None
    lookup_hints = f"{city_zh} {location_en}"
    if "\u9999\u6e2f" in lookup_hints or "hong kong" in normalize_lookup(lookup_hints):
        country_code = "HKG"
    elif "\u6fb3\u95e8" in lookup_hints or "macau" in normalize_lookup(lookup_hints):
        country_code = "MAC"
    if location_en:
        tokens = [normalize_lookup(token) for token in location_en.split(",") if normalize_lookup(token)]
        if tokens and country_code is None:
            country_code = COUNTRY_NAME_TO_CODE.get(tokens[-1])
    return {
        "city_zh": city_zh or None,
        "location_en": location_en or None,
        "country_code": country_code,
        "city_population": parse_population(match.group(3)),
    }


def parse_admission_difficulty(text: str) -> int | None:
    payload = normalize_space(text.split("\uff1a", 1)[-1] if "\uff1a" in text else text)
    base_label = strip_parenthetical(payload)
    base_score = None
    for keyword, score in ADMISSION_BASE_SCORES:
        if keyword in base_label:
            base_score = score
            break
    if base_score is None:
        base_score = 70

    rates = extract_percentages(payload)
    if rates:
        rate_score = 100 - (sum(rates) / len(rates))
        difficulty = round(base_score * 0.55 + rate_score * 0.45)
    else:
        difficulty = base_score
        if "\u4e25\u683c" in payload or "\u7ade\u4e89" in payload or "\u9876\u5c16" in payload:
            difficulty += 2
        if "\u6781\u4f4e" in payload or "\u5f88\u96be" in payload:
            difficulty += 3

    return max(45, min(98, int(round(difficulty))))


def clean_city_zh(value: str | None) -> str | None:
    text = normalize_space(value)
    if not text:
        return None
    if any(marker in text for marker in GENERIC_LOCATION_MARKERS):
        return None
    return text


def build_source_records(text: str) -> tuple[list[dict], dict[str, int]]:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    headers = []
    boundaries = [index for index, line in enumerate(lines) if NUMBERED_RE.match(line)]
    next_boundary = {
        start: boundaries[position + 1] if position + 1 < len(boundaries) else len(lines)
        for position, start in enumerate(boundaries)
    }
    for index, line in enumerate(lines):
        match = HEADER_RE.match(line)
        if match:
            zh_name = match.group(2).strip()
            en_name = match.group(3).strip()
            if any(marker in zh_name or marker in en_name for marker in HEADER_SKIP_MARKERS):
                continue
            headers.append((index, match.group(2).strip(), match.group(3).strip()))

    records = []
    duplicate_counts: dict[str, int] = {}
    for idx, (start, zh_name, en_name) in enumerate(headers):
        end = next_boundary.get(start, len(lines))
        block = lines[start + 1 : end]
        record = {
            "source_order": idx,
            "source_zh_name": zh_name,
            "source_en_name": en_name,
            "city_zh": None,
            "location_en": None,
            "country_code": None,
            "city_population": None,
            "gdp_per_capita_usd": None,
            "city_development": None,
            "city_industries": None,
            "local_companies": None,
            "tuition_usd": None,
            "school_population": None,
            "student_faculty_ratio": None,
            "nobel_laureates": None,
            "admission_difficulty": None,
            "admission_text": None,
            "chinese_student_share": None,
            "chinese_friendly": None,
            "strong_majors": None,
        }

        for line in block:
            if line.startswith(f"{FIELD_CITY}\uff1a"):
                city_info = parse_city_line(line)
                record.update(city_info)
            elif line.startswith(f"{FIELD_GDP}\uff1a"):
                record["gdp_per_capita_usd"] = parse_money_value_usd(line)
            elif line.startswith(f"{FIELD_DEVELOPMENT}\uff1a"):
                record["city_development"] = parse_percent_score(line)
            elif line.startswith(f"{FIELD_INDUSTRIES}\uff1a"):
                record["city_industries"] = split_list(line)
            elif line.startswith(f"{FIELD_COMPANIES}\uff1a"):
                record["local_companies"] = split_list(line)
            elif line.startswith(f"{FIELD_TUITION_RANGE}\uff1a") or line.startswith(f"{FIELD_TUITION}\uff1a"):
                record["tuition_usd"] = parse_money_range_usd(line)
            elif line.startswith(f"{FIELD_SCHOOL_POP}\uff1a"):
                record["school_population"] = parse_population(line)
            elif line.startswith(f"{FIELD_RATIO}\uff1a"):
                record["student_faculty_ratio"] = parse_ratio(line)
            elif line.startswith(f"{FIELD_NOBEL}\uff1a"):
                record["nobel_laureates"] = parse_nobel(line)
            elif line.startswith(f"{FIELD_ADMISSION}\uff1a"):
                record["admission_text"] = line.split("\uff1a", 1)[-1].strip()
                record["admission_difficulty"] = parse_admission_difficulty(line)
            elif line.startswith(f"{FIELD_CN_SHARE}\uff1a"):
                record["chinese_student_share"] = parse_chinese_share(line)
            elif line.startswith(f"{FIELD_FRIENDLY}\uff1a"):
                record["chinese_friendly"] = parse_percent_score(line)
            elif line.startswith(f"{FIELD_MAJORS}\uff1a"):
                record["strong_majors"] = split_list(line)

        records.append(record)
        key = normalize_lookup(en_name)
        duplicate_counts[key] = duplicate_counts.get(key, 0) + 1

    latest_by_name: dict[str, dict] = {}
    for record in records:
        key = normalize_lookup(record["source_en_name"])
        previous = latest_by_name.get(key)
        current_priority = (populated_field_count(record), record["source_order"])
        previous_priority = (
            (populated_field_count(previous), previous["source_order"])
            if previous is not None
            else (-1, -1)
        )
        if previous is None or current_priority >= previous_priority:
            latest_by_name[key] = record
    return list(latest_by_name.values()), duplicate_counts


def build_dataset_indexes(universities: list[dict]):
    alias_index: dict[str, set[str]] = {}
    records_by_id: dict[str, dict] = {}
    alias_lists_by_id: dict[str, list[str]] = {}

    for university in universities:
        records_by_id[university["id"]] = university
        raw_aliases = [
            university.get("name"),
            university.get("nameZh"),
            university.get("shortName"),
            *(university.get("searchAliases") or []),
        ]
        aliases = dedupe_preserve(raw_aliases)
        normalized_aliases = []
        seen = set()
        for alias in aliases:
            for variant in expand_name_variants(alias):
                key = normalize_lookup(variant)
                if not key or key in seen or not is_matchable_key(key):
                    continue
                seen.add(key)
                normalized_aliases.append(key)
                alias_index.setdefault(key, set()).add(university["id"])
        alias_lists_by_id[university["id"]] = normalized_aliases

    return alias_index, records_by_id, alias_lists_by_id


def source_candidate_keys(record: dict) -> list[str]:
    values = [
        record.get("source_en_name"),
        record.get("source_zh_name"),
    ]
    candidates = []
    seen = set()
    for value in values:
        for variant in expand_name_variants(value):
            key = normalize_lookup(variant)
            if not key or key in seen or not is_matchable_key(key):
                continue
            seen.add(key)
            candidates.append(key)
    return candidates


def similarity(a: str, b: str) -> float:
    ratio = SequenceMatcher(None, a, b).ratio()
    tokens_a = set(a.split())
    tokens_b = set(b.split())
    if tokens_a and tokens_b:
        overlap = len(tokens_a & tokens_b) / len(tokens_a | tokens_b)
    else:
        overlap = 0.0
    return max(ratio, overlap)


def primary_name_key(university: dict) -> str:
    return normalize_lookup(university.get("name", ""))


def choose_match(record: dict, alias_index, records_by_id, alias_lists_by_id):
    country_code = record.get("country_code")
    candidates = source_candidate_keys(record)

    for key in candidates:
        matched_ids = set(alias_index.get(key, set()))
        if country_code:
            matched_ids = {
                university_id
                for university_id in matched_ids
                if records_by_id[university_id].get("countryCode") == country_code
            }
        if len(matched_ids) == 1:
            return sorted(matched_ids), "alias", 1.0
        if len(matched_ids) > 1:
            groups = {primary_name_key(records_by_id[university_id]) for university_id in matched_ids}
            if len(groups) == 1:
                return sorted(matched_ids), "alias-duplicate", 1.0

    source_name_key = normalize_lookup(record["source_en_name"])
    pool = [
        university
        for university in records_by_id.values()
        if not country_code or university.get("countryCode") == country_code
    ]

    best = None
    second = None
    for university in pool:
        name_score = similarity(source_name_key, normalize_lookup(university.get("name", "")))
        alias_score = max((similarity(source_name_key, alias) for alias in alias_lists_by_id[university["id"]]), default=0.0)
        score = max(name_score, alias_score)
        item = (score, university["id"])
        if best is None or score > best[0]:
            second = best
            best = item
        elif second is None or score > second[0]:
            second = item

    if best is None:
        return None, "unmatched", 0.0
    if best[0] >= 0.95 and (second is None or best[0] - second[0] >= 0.04 or best[0] >= 0.98):
        best_group = primary_name_key(records_by_id[best[1]])
        duplicate_ids = sorted(
            university["id"]
            for university in pool
            if primary_name_key(university) == best_group
        )
        return duplicate_ids, "fuzzy", best[0]
    return None, "unmatched", 0.0


def merge_search_aliases(university: dict, record: dict):
    aliases = [
        *(university.get("searchAliases") or []),
        university.get("name"),
        university.get("nameZh"),
        university.get("city"),
        university.get("cityZh"),
        record.get("source_en_name"),
        record.get("source_zh_name"),
        record.get("location_en"),
        record.get("city_zh"),
    ]
    university["searchAliases"] = dedupe_preserve(aliases)


def apply_record(university: dict, record: dict):
    university["nameZh"] = record["source_zh_name"]

    city_zh = clean_city_zh(record.get("city_zh"))
    if city_zh:
        university["cityZh"] = city_zh

    if record.get("city_population") is not None:
        university["cityPopulation"] = int(record["city_population"])
    if record.get("gdp_per_capita_usd") is not None:
        university["gdpPerCapitaUsd"] = int(record["gdp_per_capita_usd"])
    if record.get("city_development") is not None:
        university["cityDevelopment"] = int(record["city_development"])
    if record.get("city_industries"):
        university["cityIndustries"] = record["city_industries"]
    if record.get("local_companies"):
        university["localCompanies"] = record["local_companies"]
    if record.get("tuition_usd") is not None:
        university["tuitionUsd"] = [int(record["tuition_usd"][0]), int(record["tuition_usd"][1])]
    if record.get("school_population") is not None:
        university["schoolPopulation"] = int(record["school_population"])
    if record.get("student_faculty_ratio") is not None:
        university["studentFacultyRatio"] = int(record["student_faculty_ratio"])
    if record.get("nobel_laureates") is not None:
        university["nobelLaureates"] = int(record["nobel_laureates"])
    if record.get("admission_difficulty") is not None:
        university["admissionDifficulty"] = int(record["admission_difficulty"])
    if record.get("chinese_student_share") is not None:
        university["chineseStudentShare"] = record["chinese_student_share"]
    if record.get("chinese_friendly") is not None:
        university["chineseFriendly"] = int(record["chinese_friendly"])
    if record.get("strong_majors"):
        university["strongMajors"] = record["strong_majors"]

    data_quality = university.get("dataQuality") or {}
    data_quality["generatedAt"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    data_quality["profiles"] = "desktop-text-source"
    university["dataQuality"] = data_quality
    merge_search_aliases(university, record)


def update_metadata(metadata: dict):
    notes = metadata.get("notes") or []
    if not isinstance(notes, list):
        notes = [str(notes)]
    notes = [note for note in notes if "desktop university text source" not in note.lower()]
    notes.append("Imported profile overrides from the user-provided desktop university text source on 2026-04-08.")
    metadata["notes"] = notes
    metadata["generatedAt"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def populated_field_count(record: dict) -> int:
    keys = [
        "city_population",
        "gdp_per_capita_usd",
        "city_development",
        "city_industries",
        "local_companies",
        "tuition_usd",
        "school_population",
        "student_faculty_ratio",
        "nobel_laureates",
        "admission_difficulty",
        "chinese_student_share",
        "chinese_friendly",
        "strong_majors",
    ]
    total = 0
    for key in keys:
        value = record.get(key)
        if value is None:
            continue
        if isinstance(value, list) and not value:
            continue
        total += 1
    return total


def printable(text: str) -> str:
    return str(text).encode("unicode_escape").decode("ascii")


def main():
    parser = argparse.ArgumentParser(description="Import university profile overrides from a desktop text source.")
    parser.add_argument("source", type=pathlib.Path, help="Path to the source TXT file.")
    parser.add_argument("dataset", type=pathlib.Path, help="Path to universities.json.")
    parser.add_argument("--dry-run", action="store_true", help="Parse and match without writing output.")
    args = parser.parse_args()

    source_text = args.source.read_text(encoding="utf-8")
    dataset = load_json(args.dataset)
    universities = dataset.get("universities") or []

    records, duplicate_counts = build_source_records(source_text)
    alias_index, records_by_id, alias_lists_by_id = build_dataset_indexes(universities)

    matched_dataset_ids = set()
    fuzzy_matched = 0
    unmatched_dataset = []
    unused_source = []
    selected_matches: dict[str, tuple[tuple[float, int, int], dict, str]] = {}

    for record in records:
        university_ids, mode, score = choose_match(record, alias_index, records_by_id, alias_lists_by_id)
        if university_ids is None:
            unused_source.append(record["source_en_name"])
            continue
        if mode == "fuzzy":
            fuzzy_matched += 1
        priority = (score, populated_field_count(record), record["source_order"])
        for university_id in university_ids:
            previous = selected_matches.get(university_id)
            if previous is None or priority > previous[0]:
                selected_matches[university_id] = (priority, record, mode)
            matched_dataset_ids.add(university_id)

    for university in universities:
        if university["id"] not in matched_dataset_ids:
            unmatched_dataset.append(university["name"])

    if not args.dry_run:
        for university_id, (_, record, _) in selected_matches.items():
            apply_record(records_by_id[university_id], record)
        update_metadata(dataset.setdefault("metadata", {}))
        write_json(args.dataset, dataset)

    duplicate_total = sum(1 for count in duplicate_counts.values() if count > 1)
    print(f"Parsed unique source records: {len(records)}")
    print(f"Source names with duplicates kept by latest record: {duplicate_total}")
    print(f"Matched dataset universities: {len(selected_matches)}/{len(universities)}")
    print(f"Fuzzy matches used: {fuzzy_matched}")
    print(f"Unmatched dataset universities: {len(unmatched_dataset)}")
    for name in unmatched_dataset[:40]:
        print(f"DATASET_ONLY {printable(name)}")
    print(f"Unused source records: {len(unused_source)}")
    for name in unused_source[:40]:
        print(f"SOURCE_ONLY {printable(name)}")


if __name__ == "__main__":
    main()

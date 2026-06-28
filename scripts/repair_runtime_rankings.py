import csv
import json
import pathlib
import sys
from datetime import datetime, timezone
from difflib import SequenceMatcher

sys.path.append(str(pathlib.Path(__file__).resolve().parent))
import import_text_source_overrides as base  # noqa: E402


USNEWS_META_SOURCE = "USNews National Universities (Undergraduate)"
USNEWS_YEAR = "2025-2026"
QS_META_SOURCE = "QS World University Rankings"
QS_YEAR = "2026"

MANUAL_USNEWS = {
    "university of michigan ann arbor": ["University of Michigan"],
    "university of washington": ["University of Washington Seattle"],
    "purdue university main campus": ["Purdue University"],
    "texas a and m university": ["Texas A&M University College Station"],
    "stony brook university suny": ["Stony Brook University"],
    "pennsylvania state university university park": ["Pennsylvania State University"],
    "tulane university of louisiana": ["Tulane University"],
    "arizona state university": [
        "Arizona State University-Tempe",
        "Arizona State University-Downtown Phoenix",
    ],
    "iowa state university of science and technology": ["Iowa State University"],
    "university of california merced": ["University of California Merced"],
    "university of colorado denver": ["University of Colorado Denver"],
}

MANUAL_QS = {
    "the university of tokyo": ["University of Tokyo"],
    "psl university": ["Universite PSL"],
    "hong kong university of science and technology": [
        "Hong Kong University of Science & Technology",
        "Hong Kong University of Science and Technology",
    ],
    "university of hong kong": ["University of Hong Kong", "The University of Hong Kong"],
    "chinese university of hong kong": [
        "Chinese University of Hong Kong",
        "The Chinese University of Hong Kong",
    ],
    "adelaide university": ["University of Adelaide"],
    "tokyo institute of technology": ["Institute of Science Tokyo"],
    "humboldt universitat zu berlin": ["Humboldt University of Berlin"],
    "alma mater studiorum university of bologna": ["University of Bologna"],
    "university of montreal": ["Universite de Montreal"],
    "rheinische friedrich wilhelms universit at bonn": ["University of Bonn"],
    "rheinische friedrich wilhelms universitat bonn": ["University of Bonn"],
    "university of southern denmark": ["University of Southern Denmark"],
    "university of florence": ["University of Florence"],
    "national taiwan normal university": ["National Taiwan Normal University"],
    "university of the philippines": ["University of the Philippines Manila"],
    "university of electronic science and technology of china": [
        "University of Electronic Science & Technology of China"
    ],
    "rheinisch westfalische technische hochschule aachen": ["RWTH Aachen University"],
    "universitat hamburg": ["University of Hamburg"],
    "goethe universitat frankfurt am main": ["Goethe University Frankfurt"],
    "university of lisbon": ["Universidade de Lisboa"],
    "universite du quebec": ["University of Quebec Montreal"],
}


def load_json(path: pathlib.Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: pathlib.Path, payload):
    path.write_text(f"{json.dumps(payload, ensure_ascii=False, indent=2)}\n", encoding="utf-8")


def school_aliases(school: dict) -> list[str]:
    values = [
        school.get("name"),
        school.get("nameZh"),
        school.get("shortName"),
        *(school.get("searchAliases") or []),
    ]
    aliases = []
    seen = set()
    for value in values:
        for variant in base.expand_name_variants(value):
            key = base.normalize_lookup(variant)
            if not key or key in seen:
                continue
            seen.add(key)
            aliases.append(key)
    return aliases


def row_aliases(name: str) -> list[str]:
    aliases = []
    seen = set()
    for variant in base.expand_name_variants(name):
        key = base.normalize_lookup(variant)
        if not key or key in seen:
            continue
        seen.add(key)
        aliases.append(key)
    return aliases


def similarity(left: list[str], right: list[str]) -> float:
    return max(SequenceMatcher(None, a, b).ratio() for a in left for b in right)


def build_exact_index(schools: list[dict]):
    exact = {}
    alias_cache = {}
    for school in schools:
        aliases = school_aliases(school)
        alias_cache[school["id"]] = aliases
        for alias in aliases:
            exact.setdefault(alias, []).append(school)
    return exact, alias_cache


def match_rows(rows: list[dict], schools: list[dict], manual_map: dict[str, list[str]]):
    school_by_name = {school["name"]: school for school in schools}
    exact_index, alias_cache = build_exact_index(schools)
    matched = {}
    used_ids = set()
    remaining_rows = []

    for row in rows:
        row_name = str(row["name"]).strip()
        row_keys = row_aliases(row_name)
        manual_targets = []
        for key in row_keys:
            manual_targets.extend(manual_map.get(key, []))
        if manual_targets:
            for name in manual_targets:
                school = school_by_name.get(name)
                if school and school["id"] not in used_ids:
                    matched[school["id"]] = row
                    used_ids.add(school["id"])
            continue

        exact_target = None
        for key in row_keys:
            candidates = [candidate for candidate in exact_index.get(key, []) if candidate["id"] not in used_ids]
            if len(candidates) == 1:
                exact_target = candidates[0]
                break
        if exact_target is not None:
            matched[exact_target["id"]] = row
            used_ids.add(exact_target["id"])
            continue

        remaining_rows.append(row)

    unmatched_rows = []
    for row in remaining_rows:
        row_name = str(row["name"]).strip()
        row_keys = row_aliases(row_name)
        best = None
        second = None
        for school in schools:
            if school["id"] in used_ids:
                continue
            score = similarity(row_keys, alias_cache[school["id"]])
            item = (score, school)
            if best is None or score > best[0]:
                second = best
                best = item
            elif second is None or score > second[0]:
                second = item

        best_score = best[0] if best else 0
        second_score = second[0] if second else 0
        confident = (
            best_score >= 0.985
            or (best_score >= 0.95 and best_score - second_score >= 0.02)
            or (best_score >= 0.92 and best_score - second_score >= 0.06)
        )
        if best and confident:
            matched[best[1]["id"]] = row
            used_ids.add(best[1]["id"])
        else:
            unmatched_rows.append(
                {
                    "row": row,
                    "bestScore": round(best_score, 4),
                    "bestSchool": best[1]["name"] if best else None,
                }
            )

    missing_school_names = [school["name"] for school in schools if school["id"] not in matched]
    return matched, unmatched_rows, missing_school_names


def row_rank(row: dict) -> int | None:
    raw = str(row.get("rank") or "").strip()
    digits = "".join(ch for ch in raw if ch.isdigit())
    if not digits:
        return None
    return int(digits)


def rebuild_rank_files(root: pathlib.Path):
    modular_root = root / "src" / "data" / "modular"
    core_path = modular_root / "schools" / "core.json"
    usnews_path = modular_root / "rankings" / "usnews.json"
    qs_path = modular_root / "rankings" / "qs.json"
    legacy_path = root / "src" / "data" / "universities.json"

    ranking_root = root / "data" / "ranking_sources"
    usnews_source_path = ranking_root / "usnews_national_2025_2026.json"
    qs_source_path = ranking_root / "qs_world_2026_top1500.csv"
    unmatched_us_path = ranking_root / "unmatched-usnews-national-2025-2026.json"
    unmatched_qs_path = ranking_root / "unmatched-qs-world-2026.json"

    core = load_json(core_path)
    legacy = load_json(legacy_path)
    us_rows = load_json(usnews_source_path)["items"]
    with qs_source_path.open("r", encoding="utf-8-sig") as file:
        qs_rows = list(csv.DictReader(file))

    us_schools = [school for school in core if school["countryCode"] == "USA"]
    non_us_schools = [school for school in core if school["countryCode"] != "USA"]

    us_matched, us_unmatched_rows, us_missing_schools = match_rows(us_rows, us_schools, MANUAL_USNEWS)
    qs_matched, qs_unmatched_rows, qs_missing_schools = match_rows(qs_rows, non_us_schools, MANUAL_QS)

    usnews_payload = {
        "meta": {
            "source": USNEWS_META_SOURCE,
            "updatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        },
        "rankings": {},
    }
    for school in us_schools:
        row = us_matched.get(school["id"])
        usnews_payload["rankings"][school["id"]] = {
            "rank": row_rank(row) if row else None,
            "year": USNEWS_YEAR,
        }

    qs_payload = {
        "meta": {
            "source": QS_META_SOURCE,
            "updatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        },
        "rankings": {},
    }
    for school in non_us_schools:
        row = qs_matched.get(school["id"])
        qs_payload["rankings"][school["id"]] = {
            "rank": row_rank(row) if row else None,
            "year": QS_YEAR,
        }

    legacy_universities = legacy.get("universities") or []
    legacy_by_id = {school["id"]: school for school in legacy_universities}
    for school in us_schools:
        target = legacy_by_id.get(school["id"])
        if not target:
            continue
        entry = usnews_payload["rankings"][school["id"]]
        target["ranking"] = {
            "source": USNEWS_META_SOURCE,
            "year": entry["year"],
            "value": entry["rank"],
        }
    for school in non_us_schools:
        target = legacy_by_id.get(school["id"])
        if not target:
            continue
        entry = qs_payload["rankings"][school["id"]]
        target["ranking"] = {
            "source": QS_META_SOURCE,
            "year": entry["year"],
            "value": entry["rank"],
        }

    notes = legacy.setdefault("metadata", {}).get("notes") or []
    if not isinstance(notes, list):
        notes = [str(notes)]
    notes = [note for note in notes if "ranking bucket repair" not in str(note).lower()]
    notes.append("Ranking bucket repair applied on 2026-04-08: USA schools restored to USNews National Universities, non-USA schools restored to QS World University Rankings.")
    legacy["metadata"]["notes"] = notes
    legacy["metadata"]["generatedAt"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    write_json(usnews_path, usnews_payload)
    write_json(qs_path, qs_payload)
    write_json(legacy_path, legacy)

    write_json(
        unmatched_us_path,
        {
            "source": USNEWS_META_SOURCE,
            "totalRows": len(us_rows),
            "matched": len(us_matched),
            "unmatched": len(us_unmatched_rows),
            "missingSchools": us_missing_schools,
            "items": us_unmatched_rows[:300],
        },
    )
    write_json(
        unmatched_qs_path,
        {
            "source": f"{QS_META_SOURCE} {QS_YEAR}",
            "totalRows": len(qs_rows),
            "matched": len(qs_matched),
            "unmatched": len(qs_unmatched_rows),
            "missingSchools": qs_missing_schools,
            "items": qs_unmatched_rows[:500],
        },
    )

    return {
        "usSchools": len(us_schools),
        "usMatched": len(us_matched),
        "usMissing": len(us_missing_schools),
        "nonUsSchools": len(non_us_schools),
        "qsMatched": len(qs_matched),
        "qsMissing": len(qs_missing_schools),
    }


def main():
    stats = rebuild_rank_files(pathlib.Path(__file__).resolve().parent.parent)
    print(json.dumps(stats, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

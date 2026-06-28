import argparse
import json
import pathlib
import re
import sys
from datetime import datetime, timezone

sys.path.append(str(pathlib.Path(__file__).resolve().parent))
import import_text_source_overrides as base  # noqa: E402


HEADER_RE = re.compile(r"^(\d+)\.\s+(.*?)\s*\((.*?)\)\s*$")

FIELD_CITY_POP = "城市人口"
FIELD_GDP = "城市人均 GDP"
FIELD_DEVELOPMENT = "发达度"
FIELD_INDUSTRIES = "优势产业"
FIELD_COMPANIES = "强势企业"
FIELD_TUITION = "学费区间"
FIELD_SCHOOL_POP = "学校人数"
FIELD_RATIO = "师生比"
FIELD_NOBEL = "诺贝尔奖人数"
FIELD_ADMISSION = "录取难度"
FIELD_CN_SHARE = "中国留学生占比"
FIELD_FRIENDLY = "友好度"
FIELD_MAJORS = "优势专业"

NAME_MAP = {
    "University of Chinese Academy of Sciences": ["University of Chinese Academy of Sciences, CAS"],
    "UT Southwestern Medical Center": ["University of Texas Southwestern Medical Center Dallas"],
    "University of Maryland, Baltimore": ["University of Maryland Baltimore"],
    "UMass Chan Medical School / Worcester": ["University of Massachusetts Worcester"],
    "UT Health Science Center Memphis": ["University of Tennessee Health Science Center"],
    "University of California, Merced": ["University of California Merced"],
}


def parse_city_population_line(text: str):
    payload = text.split("：", 1)[-1].strip() if "：" in text else text.strip()
    city_zh = None
    if "，" in payload:
        city_zh = payload.split("，", 1)[0].strip()
    elif "," in payload:
        city_zh = payload.split(",", 1)[0].strip()
    return {
        "city_zh": base.clean_city_zh(city_zh),
        "city_population": base.parse_population(payload),
    }


def parse_header(line: str):
    match = HEADER_RE.match(line.strip())
    if not match:
        return None
    return {
        "source_order": int(match.group(1)),
        "source_en_name": match.group(2).strip(),
        "source_zh_name": match.group(3).strip(),
    }


def parse_records(text: str):
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    header_positions = []
    for idx, line in enumerate(lines):
        if HEADER_RE.match(line):
            header_positions.append(idx)

    records = []
    for pos, start in enumerate(header_positions):
        header = parse_header(lines[start])
        if header is None:
            continue
        end = header_positions[pos + 1] if pos + 1 < len(header_positions) else len(lines)
        block = lines[start + 1 : end]
        record = {
            **header,
            "city_zh": None,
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
            "chinese_student_share": None,
            "chinese_friendly": None,
            "strong_majors": None,
        }
        for line in block:
            if line.startswith(f"{FIELD_CITY_POP}："):
                record.update(parse_city_population_line(line))
            elif line.startswith(f"{FIELD_GDP}："):
                record["gdp_per_capita_usd"] = base.parse_money_value_usd(line)
            elif line.startswith(f"{FIELD_DEVELOPMENT}："):
                record["city_development"] = base.parse_percent_score(line)
            elif line.startswith(f"{FIELD_INDUSTRIES}："):
                record["city_industries"] = base.split_list(line)
            elif line.startswith(f"{FIELD_COMPANIES}："):
                record["local_companies"] = base.split_list(line)
            elif line.startswith(f"{FIELD_TUITION}："):
                record["tuition_usd"] = base.parse_money_range_usd(line)
            elif line.startswith(f"{FIELD_SCHOOL_POP}："):
                record["school_population"] = base.parse_population(line)
            elif line.startswith(f"{FIELD_RATIO}："):
                record["student_faculty_ratio"] = base.parse_ratio(line)
            elif line.startswith(f"{FIELD_NOBEL}："):
                record["nobel_laureates"] = base.parse_nobel(line)
            elif line.startswith(f"{FIELD_ADMISSION}："):
                record["admission_difficulty"] = base.parse_admission_difficulty(line)
            elif line.startswith(f"{FIELD_CN_SHARE}："):
                record["chinese_student_share"] = base.parse_chinese_share(line)
            elif line.startswith(f"{FIELD_FRIENDLY}："):
                record["chinese_friendly"] = base.parse_percent_score(line)
            elif line.startswith(f"{FIELD_MAJORS}："):
                record["strong_majors"] = base.split_list(line)
        records.append(record)
    return records


def target_names_for_record(record: dict):
    exact = record["source_en_name"]
    return NAME_MAP.get(exact, [exact])


def find_targets(universities: list[dict], record: dict):
    targets = []
    target_names = set(target_names_for_record(record))
    for university in universities:
        if university.get("name") in target_names:
            targets.append(university)
    return targets


def apply_record(university: dict, record: dict):
    university["nameZh"] = record["source_zh_name"]
    if record.get("city_zh"):
        university["cityZh"] = record["city_zh"]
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

    aliases = [
        *(university.get("searchAliases") or []),
        university.get("name"),
        university.get("nameZh"),
        university.get("city"),
        university.get("cityZh"),
        record.get("source_en_name"),
        record.get("source_zh_name"),
    ]
    university["searchAliases"] = base.dedupe_preserve(aliases)

    data_quality = university.get("dataQuality") or {}
    data_quality["generatedAt"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    data_quality["profiles"] = "desktop-supplement-source"
    university["dataQuality"] = data_quality


def update_metadata(metadata: dict):
    notes = metadata.get("notes") or []
    if not isinstance(notes, list):
        notes = [str(notes)]
    notes = [note for note in notes if "supplement profile" not in note.lower()]
    notes.append("Imported supplement profile overrides from the user-provided desktop 补充.txt on 2026-04-08.")
    metadata["notes"] = notes
    metadata["generatedAt"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def main():
    parser = argparse.ArgumentParser(description="Import supplement university profiles from 补充.txt.")
    parser.add_argument("source", type=pathlib.Path, help="Path to 补充.txt")
    parser.add_argument("dataset", type=pathlib.Path, help="Path to universities.json")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    text = args.source.read_text(encoding="utf-8")
    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    universities = dataset.get("universities") or []
    records = parse_records(text)

    matched_records = 0
    matched_universities = set()
    unmatched_records = []

    for record in records:
        targets = find_targets(universities, record)
        if not targets:
            unmatched_records.append(record["source_en_name"])
            continue
        matched_records += 1
        for university in targets:
            matched_universities.add(university["name"])
            if not args.dry_run:
                apply_record(university, record)

    if not args.dry_run:
        update_metadata(dataset.setdefault("metadata", {}))
        args.dataset.write_text(json.dumps(dataset, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"Parsed supplement records: {len(records)}")
    print(f"Matched supplement records: {matched_records}/{len(records)}")
    print(f"Updated universities: {len(matched_universities)}")
    print(f"Unmatched supplement records: {len(unmatched_records)}")
    for name in unmatched_records:
        print(f"UNMATCHED {name}")


if __name__ == "__main__":
    main()

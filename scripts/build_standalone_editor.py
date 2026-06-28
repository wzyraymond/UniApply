import json
import pathlib
import shutil
import zipfile


ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE_RUNTIME_DIR = ROOT / "release" / "win-unpacked"
TARGET_DIR_BASENAME = "学校数据与算法编辑工具-win-unpacked"
TARGET_ZIP_BASENAME = "学校数据与算法编辑工具-portable"
TARGET_DIR = ROOT / "release" / TARGET_DIR_BASENAME
TARGET_ZIP = ROOT / "release" / f"{TARGET_ZIP_BASENAME}.zip"
APP_DIR = TARGET_DIR / "resources" / "app"
EDITOR_EXE_NAME = "学校数据与算法编辑工具.exe"


def ensure_exists(path: pathlib.Path, label: str):
    if not path.exists():
        raise FileNotFoundError(f"{label} 不存在：{path}")


def write_json(path: pathlib.Path, payload):
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def copy_tree(src: pathlib.Path, dst: pathlib.Path):
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst)


def pick_available_target(base_name: str, suffix: str) -> pathlib.Path:
    base_dir = ROOT / "release"
    first = base_dir / f"{base_name}{suffix}"
    if not first.exists():
        return first
    for index in range(2, 100):
        candidate = base_dir / f"{base_name}-{index}{suffix}"
        if not candidate.exists():
            return candidate
    raise RuntimeError(f"无法为 {base_name}{suffix} 选择新的输出目录。")


def make_zip(source_dir: pathlib.Path, zip_path: pathlib.Path):
    if zip_path.exists():
        zip_path.unlink()
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for item in source_dir.rglob("*"):
            archive.write(item, item.relative_to(source_dir.parent))


def main():
    ensure_exists(SOURCE_RUNTIME_DIR, "主程序运行时目录")
    ensure_exists(ROOT / "dist" / "editor.html", "编辑工具构建产物")
    ensure_exists(ROOT / "electron" / "editor-main.mjs", "编辑工具主进程入口")
    ensure_exists(ROOT / "electron" / "editor-preload.mjs", "编辑工具 preload")

    global TARGET_DIR, TARGET_ZIP, APP_DIR
    TARGET_DIR = pick_available_target(TARGET_DIR_BASENAME, "")
    TARGET_ZIP = pick_available_target(TARGET_ZIP_BASENAME, ".zip")
    APP_DIR = TARGET_DIR / "resources" / "app"

    copy_tree(SOURCE_RUNTIME_DIR, TARGET_DIR)

    source_exe = TARGET_DIR / "electron.exe"
    if source_exe.exists():
      shutil.copy2(source_exe, TARGET_DIR / EDITOR_EXE_NAME)

    if APP_DIR.exists():
        shutil.rmtree(APP_DIR)
    APP_DIR.mkdir(parents=True, exist_ok=True)

    shutil.copytree(ROOT / "dist", APP_DIR / "dist")
    shutil.copytree(ROOT / "electron", APP_DIR / "electron")
    write_json(
        APP_DIR / "package.json",
        {
            "name": "world-university-data-editor",
            "version": "0.0.0",
            "type": "module",
            "main": "electron/editor-main.mjs",
        },
    )

    make_zip(TARGET_DIR, TARGET_ZIP)

    print(f"Standalone editor created: {TARGET_DIR}")
    print(f"Primary EXE: {TARGET_DIR / EDITOR_EXE_NAME}")
    print(f"Portable ZIP: {TARGET_ZIP}")


if __name__ == "__main__":
    main()

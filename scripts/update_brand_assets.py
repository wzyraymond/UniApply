from __future__ import annotations

import base64
import io
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(
    r"D:\软件\xwechat_files\wxid_0ww2abvl4uvc22_8a25\temp\RWTemp\2026-04\3e78c403cd806d7744f841def166eea8\a9d91c483a83437165ee4812fa5fc801.png"
)


def find_icon_bounds(image: Image.Image, threshold: int = 80) -> tuple[int, int, int, int]:
    rgb = image.convert("RGB")
    width, height = rgb.size
    xs: list[int] = []
    ys: list[int] = []
    for y in range(height):
        for x in range(width):
            r, g, b = rgb.getpixel((x, y))
            if max(r, g, b) < threshold:
                xs.append(x)
                ys.append(y)
    if not xs or not ys:
        return 0, 0, width, height
    left = max(0, min(xs) - 10)
    top = max(0, min(ys) - 10)
    right = min(width, max(xs) + 10)
    bottom = min(height, max(ys) + 10)
    return left, top, right, bottom


def rounded_icon_from_source(source: Path, size: int = 1024) -> Image.Image:
    original = Image.open(source).convert("RGBA")
    left, top, right, bottom = find_icon_bounds(original)
    trim = 14
    left += trim
    top += trim
    right -= trim
    bottom -= trim
    width = right - left
    height = bottom - top
    side = max(width, height)
    cx = left + width / 2
    cy = top + height / 2
    square_left = max(0, int(round(cx - side / 2)))
    square_top = max(0, int(round(cy - side / 2)))
    square_right = min(original.width, square_left + side)
    square_bottom = min(original.height, square_top + side)

    cropped = original.crop((square_left, square_top, square_right, square_bottom))
    cleaned = cropped.copy()
    for y in range(cleaned.height):
        for x in range(cleaned.width):
            r, g, b, a = cleaned.getpixel((x, y))
            if a == 0:
                continue
            if min(r, g, b) > 180 and (max(r, g, b) - min(r, g, b)) < 35:
                cleaned.putpixel((x, y), (0, 0, 0, 0))
    icon = cleaned.resize((size, size), Image.LANCZOS)

    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    inset = int(size * 0.012)
    radius = int(size * 0.19)
    draw.rounded_rectangle((inset, inset, size - inset - 1, size - inset - 1), radius=radius, fill=255)

    rounded = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rounded.paste(icon, (0, 0), mask)
    return rounded


def write_png(image: Image.Image, path: Path, size: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.resize((size, size), Image.LANCZOS).save(path, format="PNG")


def write_ico(image: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(
        path,
        format="ICO",
        sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)],
    )


def svg_wrapper_for_png(image: Image.Image) -> str:
    buffer = io.BytesIO()
    image.resize((256, 256), Image.LANCZOS).save(buffer, format="PNG")
    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">'
        f'<image href="data:image/png;base64,{encoded}" width="256" height="256"/>'
        "</svg>"
    )


def load_font(size: int, bold: bool = False):
    candidates = [
        Path(r"C:\Windows\Fonts\segoeuib.ttf") if bold else Path(r"C:\Windows\Fonts\segoeui.ttf"),
        Path(r"C:\Windows\Fonts\arialbd.ttf") if bold else Path(r"C:\Windows\Fonts\arial.ttf"),
    ]
    for candidate in candidates:
        if candidate.exists():
            return ImageFont.truetype(str(candidate), size)
    return ImageFont.load_default()


def make_header(icon: Image.Image) -> Image.Image:
    width, height = 150, 57
    base = Image.new("RGB", (width, height), "#07111d")
    draw = ImageDraw.Draw(base)
    for y in range(height):
        t = y / max(1, height - 1)
        color = (
            int(8 + (17 - 8) * t),
            int(18 + (30 - 18) * t),
            int(31 + (48 - 31) * t),
        )
        draw.line((0, y, width, y), fill=color)
    draw.rounded_rectangle((0, 0, width - 1, height - 1), radius=14, outline=(66, 100, 144))
    small = icon.resize((38, 38), Image.LANCZOS)
    base.paste(small, (8, 9), small)
    title_font = load_font(15, bold=True)
    sub_font = load_font(8)
    draw.text((54, 11), "UniApply", font=title_font, fill=(241, 248, 255))
    draw.text((54, 30), "Offline Application Planner", font=sub_font, fill=(171, 189, 216))
    return base


def make_sidebar(icon: Image.Image) -> Image.Image:
    width, height = 164, 314
    base = Image.new("RGB", (width, height), "#07111d")
    draw = ImageDraw.Draw(base)
    for y in range(height):
        t = y / max(1, height - 1)
        color = (
            int(6 + (18 - 6) * t),
            int(14 + (36 - 14) * t),
            int(24 + (58 - 24) * t),
        )
        draw.line((0, y, width, y), fill=color)
    icon_large = icon.resize((86, 86), Image.LANCZOS)
    base.paste(icon_large, ((width - 86) // 2, 48), icon_large)
    title_font = load_font(20, bold=True)
    body_font = load_font(10)
    draw.text((28, 156), "UniApply", font=title_font, fill=(242, 248, 255))
    draw.text((23, 187), "Local-first admission workflow", font=body_font, fill=(168, 186, 214))
    draw.text((23, 205), "Map · Planner · Archive · Results", font=body_font, fill=(168, 186, 214))
    draw.text((23, 252), "Core data stays on-device.", font=body_font, fill=(205, 223, 246))
    draw.text((23, 270), "Maps may request public tiles.", font=body_font, fill=(205, 223, 246))
    return base


def main() -> None:
    rounded = rounded_icon_from_source(SOURCE, 1024)

    public_icon = ROOT / "public" / "app-icon.png"
    build_icon = ROOT / "build" / "icon.png"
    build_ico = ROOT / "build" / "icon.ico"
    favicon_svg = ROOT / "public" / "favicon.svg"
    installer_header = ROOT / "build" / "installerHeader.bmp"
    installer_sidebar = ROOT / "build" / "installerSidebar.bmp"

    write_png(rounded, public_icon, 1024)
    write_png(rounded, build_icon, 1024)
    write_ico(rounded, build_ico)
    favicon_svg.write_text(svg_wrapper_for_png(rounded), encoding="utf-8")
    make_header(rounded).save(installer_header, format="BMP")
    make_sidebar(rounded).save(installer_sidebar, format="BMP")

    print(
        {
            "public_icon": str(public_icon),
            "build_icon": str(build_icon),
            "build_ico": str(build_ico),
            "favicon_svg": str(favicon_svg),
            "installer_header": str(installer_header),
            "installer_sidebar": str(installer_sidebar),
        }
    )


if __name__ == "__main__":
    main()

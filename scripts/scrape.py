"""Refresh the local Winckelmans catalogue and reference pattern data."""

import html
import io
import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

import yaml
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
PATTERNS = ROOT / "public" / "patterns"
SWATCHES = ROOT / "public" / "swatches"
# Transcribed from the formats diagram. Keys match src/geometry/shapes.ts.
FORMATS = {
    "Square": [12, 20, 35, 50, 70, 100, 150, 200],
    "Rectangle": ["23.5×50", "50×100", "50×150", "100×200", "25×150"],
    "Octagon": [100, 150],
    "Hexagon": [25, 50, 100, 150],
    "Triangle": [35, 50, 70, 100],
    "Isosceles": [85],
    "Equilateral": [55],
    "Shuttle": [150],
    "Cross": [70],
    "Diamond": [50],
    "Round": [18],
    "Honeycomb": [32],
    "Lens": [52],
    "Star": [37],
}
PLAIN_COUNT = 32
SPECKLED_COUNT = 9
PATTERN_COUNT = 57


def fetch(url):
    return subprocess.check_output(
        ["curl", "-fsSL", "--retry", "2", "--max-time", "35", url]
    )


def entries(page):
    listing = fetch(f"https://www.winckelmans.com/en/{page}/").decode()
    for item in listing.split("</li>"):
        label = re.search(r"element-0 esg-transition[^>]*>(.*?)</div>", item)
        if label:
            yield label[1], item


def colour(pair):
    index, (label, item) = pair
    name, code = label.rsplit("-", 1)
    if not re.fullmatch("[a-zA-Z0-9]+", code):
        raise ValueError(f"Unexpected colour code {code!r}")
    url = re.findall('data-lazysrc="([^"]+)', item)[-1]
    image = Image.open(io.BytesIO(fetch(url))).convert("RGB")
    image.thumbnail((128, 128))
    rgb = image.resize((1, 1)).getpixel((0, 0))
    return {
        "name": name.title(),
        "code": code,
        "hex": "#{:02x}{:02x}{:02x}".format(*rgb),
        "speckled": index >= PLAIN_COUNT,
    }, image


def variations(pair):
    code, item = pair
    if not re.fullmatch(r"ENC[0-9]+", code):
        raise ValueError(f"Unexpected encaustic code {code!r}")
    url = re.search('eg-invisiblebutton" href="([^"]+)', item)[1]
    page = fetch(url).decode()
    match = re.search('data-product_variations="([^"]+)', page)
    records = json.loads(html.unescape(match[1])) if match else None
    if not records:
        raise ValueError(f"Missing variations for {code}")
    return [(code, record) for record in records]


def decorated_sample(pair):
    code, record = pair
    url = record["image"]["full_src"]
    try:
        raw = fetch(url)
    except subprocess.CalledProcessError as error:
        if error.returncode != 22:
            raise
        status = subprocess.check_output(
            [
                "curl",
                "-sSL",
                "--max-time",
                "35",
                "-o",
                "/dev/null",
                "-w",
                "%{http_code}",
                url,
            ]
        )
        if status != b"404":
            raise
        print(f"Skipping missing {code} image: {url}", file=sys.stderr)
        return None
    image = Image.open(io.BytesIO(raw)).convert("RGB")
    return {
        "name": ", ".join(record["attributes"].values()),
        "code": code,
        "variation": int(record["variation_id"]),
        "hex": "#{:02x}{:02x}{:02x}".format(*image.resize((1, 1)).getpixel((0, 0))),
        "speckled": False,
        "decorated": True,
    }, image


def decorated_samples(pool):
    items = sorted(
        pair for pair in entries("decorated-tiles") if "filter-encaustics " in pair[1]
    )
    codes = {code for code, _ in items}
    if not items or len(codes) != len(items):
        raise ValueError("Missing or duplicate encaustic designs")
    variants = [v for group in pool.map(variations, items) for v in group]
    samples = [s for s in pool.map(decorated_sample, variants) if s]
    if codes != {row["code"] for row, _ in samples}:
        raise ValueError("An encaustic design has no working images")
    return samples


def save_swatches(folder, samples):
    for row, image in samples:
        group = "speckled" if row["speckled"] else "plain"
        stem = row["code"]
        if row.get("decorated"):
            group = "decorated"
            stem += f"-{row['variation']}"
        (folder / group).mkdir(parents=True, exist_ok=True)
        image.save(folder / group / f"{stem}.jpg", quality=92)


def border_graphic(body, url):
    # Flat colour examples are wide inline illustrations in the product description.
    for tag in re.findall(r"<img\b[^>]*>", body):
        attrs = dict(re.findall(r'([\w-]+)="([^"]*)"', tag))
        if "wp-image-" not in attrs.get("class", "") or not attrs.get("src"):
            continue
        width, height = attrs.get("width", ""), attrs.get("height", "")
        if width.isdigit() and height.isdigit() and 0 < 4 * int(height) < int(width):
            source = html.unescape(attrs["src"])
            # Keep the original Phoenix colour selection.
            if "phoenix-border" in url and "Phoenix-NOI-BEF-BEU" not in source:
                continue
            return source
    raise ValueError(f"Missing flat border graphic for {url}")


def pattern_category(item):
    classes = item.rsplit("<li ", 1)[-1].split(">", 1)[0]
    categories = {
        "filter-borders": "borders",
        "filter-mosaic-combinations": "fill",
        "filter-design-borders": "combined",
    }
    matches = set(re.findall(r"filter-[\w-]+", classes)) & categories.keys()
    if len(matches) != 1:
        raise ValueError(f"Unexpected pattern category in {classes}")
    return categories[matches.pop()]


def pattern_image(item, url, body, category):
    slug = url.rstrip("/").split("/")[-1]
    if not re.fullmatch(r"[a-z0-9_-]+", slug):
        raise ValueError(f"Unexpected pattern URL {url}")
    if category == "borders":
        graphic = border_graphic(body, url)
    else:
        source = re.search('data-lazysrc="([^"]+)', item)
        if not source:
            raise ValueError(f"Missing pattern image for {url}")
        graphic = html.unescape(source[1])
    image = Image.open(io.BytesIO(fetch(graphic))).convert("RGB")
    image.thumbnail((640, 640), Image.Resampling.LANCZOS)
    return f"{slug}.webp", image


def product(pair):
    name, item = pair
    url = re.search('eg-invisiblebutton" href="([^"]+)', item)[1]
    # Some product pages occasionally return an incomplete response.
    for _ in range(2):
        body = fetch(url).decode().split("</head>")[-1].split("Related products")[0]
        text = " ".join(html.unescape(re.sub("<[^>]*>", " ", body)).split())
        match = re.search(
            r"\bComposition\b\s*:?\s*(.*?)(?:Please refer|Consulter la fiche|Designs and borders)",
            text,
            re.IGNORECASE,
        )
        if match and match[1].strip():
            category = pattern_category(item)
            filename, image = pattern_image(item, url, body, category)
            return {
                "name": name,
                "url": url,
                "category": category,
                "image": filename,
                "composition": match[1],
            }, image
    raise ValueError(f"Missing composition for {name} at {url}")


def main():
    with ThreadPoolExecutor(max_workers=6) as pool:
        samples = list(pool.map(colour, enumerate(entries("formats-and-colors"))))
        if len(samples) != PLAIN_COUNT + SPECKLED_COUNT or len(
            {row["code"] for row, _ in samples}
        ) != len(samples):
            raise ValueError("Review colour count, order and codes on the formats page")
        samples.extend(decorated_samples(pool))
        products = [*entries("designs-borders"), *entries("mosaic-combinations")]
        if len(products) != PATTERN_COUNT:
            raise ValueError("Review pattern counts on the manufacturer pages")
        designs = list(pool.map(product, products))

    # Stage all assets before replacing anything in the working catalogue.
    with TemporaryDirectory(dir=ROOT) as folder:
        stage = Path(folder)
        save_swatches(stage, samples)
        patterns = [row for row, _ in designs]
        for row, image in designs:
            folder = stage / row["category"]
            folder.mkdir(exist_ok=True)
            image.save(folder / row["image"], quality=90)
        tiles = {"formats": FORMATS, "colours": [row for row, _ in samples]}
        for filename, records in [("tiles.yaml", tiles), ("patterns.yaml", patterns)]:
            (stage / filename).write_text(
                yaml.safe_dump(records, allow_unicode=True, sort_keys=False),
                encoding="utf-8",
            )
        for path in stage.rglob("*"):
            if path.is_dir():
                continue
            target = {
                ".jpg": SWATCHES / path.parent.name,
                ".webp": PATTERNS / path.parent.name,
                ".yaml": DATA,
            }[path.suffix]
            target.mkdir(parents=True, exist_ok=True)
            path.replace(target / path.name)


if __name__ == "__main__":
    main()

"""Refresh the local Winckelmans catalogue and reference pattern data."""

import html
import io
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

import yaml
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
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


def product(pair):
    name, item = pair
    url = re.search('eg-invisiblebutton" href="([^"]+)', item)[1]
    # Some product pages occasionally return an incomplete response.
    for _ in range(2):
        body = fetch(url).decode().split("</head>")[-1].split("Related products")[0]
        text = " ".join(html.unescape(re.sub("<[^>]*>", " ", body)).split())
        match = re.search(
            r"Composition\s*:?\s*(.*?)(?:Please refer|Designs and borders|$)",
            text,
            re.IGNORECASE,
        )
        if match and match[1].strip():
            return {"name": name, "url": url, "composition": match[1]}
    raise ValueError(f"Missing composition for {name} at {url}")


def main():
    with ThreadPoolExecutor(max_workers=6) as pool:
        samples = list(pool.map(colour, enumerate(entries("formats-and-colors"))))
        if len(samples) != PLAIN_COUNT + SPECKLED_COUNT or len(
            {row["code"] for row, _ in samples}
        ) != len(samples):
            raise ValueError("Review colour count, order and codes on the formats page")
        products = [*entries("designs-borders"), *entries("mosaic-combinations")]
        if len(products) != PATTERN_COUNT:
            raise ValueError("Review pattern counts on the manufacturer pages")
        patterns = list(pool.map(product, products))

    # Stage all assets before replacing anything in the working catalogue.
    with TemporaryDirectory(dir=ROOT) as folder:
        stage = Path(folder)
        for row, image in samples:
            image.save(stage / (row["code"] + ".jpg"), quality=92)
        tiles = {"formats": FORMATS, "colours": [row for row, _ in samples]}
        for filename, records in [("tiles.yaml", tiles), ("patterns.yaml", patterns)]:
            (stage / filename).write_text(
                yaml.safe_dump(records, allow_unicode=True, sort_keys=False),
                encoding="utf-8",
            )
        for path in stage.iterdir():
            target = SWATCHES if path.suffix == ".jpg" else DATA
            target.mkdir(parents=True, exist_ok=True)
            path.replace(target / path.name)


if __name__ == "__main__":
    main()

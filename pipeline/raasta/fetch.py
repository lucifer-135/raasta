"""Downloads the map of the study box from OpenStreetMap, and building heights from Google Open Buildings."""

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from pathlib import Path

from raasta.buildings import fetch_buildings

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
BUSY_CODES = (429, 502, 504)
FIRST_WAIT_SECONDS = 10
ATTEMPTS = 7

BOX = "26.38,80.22,26.54,80.42"
# Rivers and parks run on into the strip of ground drawn around the study box.
WIDER_BOX = "26.36,80.19,26.56,80.45"
ROADS = "motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street"
QUERIES = {
    "roads.json": f'[out:json][timeout:180];way["highway"~"^({ROADS})(_link)?$"]({BOX});(._;>;);out body;',
    "rail.json": f'[out:json][timeout:90];way["railway"="rail"]({BOX});out body geom;',
    "river.json": f'[out:json][timeout:90];way["waterway"="river"]({BOX});out body geom;',
    "land.json": "[out:json][timeout:90];("
    + "".join(
        f"{kind}[{tag}]({WIDER_BOX});"
        for kind, tag in (
            ("way", '"natural"="water"'),
            ("relation", '"natural"="water"'),
            ("way", '"waterway"="riverbank"'),
            ("way", '"natural"~"^(wood|scrub|grassland)$"'),
            ("way", '"landuse"~"^(grass|forest|recreation_ground|orchard)$"'),
            ("way", '"leisure"~"^(park|golf_course|garden|pitch|nature_reserve)$"'),
            ("relation", '"leisure"="park"'),
        )
    )
    + ");out body geom;",
}
BUILDINGS = "buildings.tif"


def fetch_overpass(query: str, open_url: Callable = urllib.request.urlopen, wait: Callable = time.sleep) -> dict:
    """Asks Overpass, and waits longer after each "busy" answer."""
    body = urllib.parse.urlencode({"data": query}).encode()
    request = urllib.request.Request(OVERPASS_URL, body, {"User-Agent": "raasta-map/0.1"})
    for attempt in range(ATTEMPTS):
        try:
            with open_url(request, timeout=200) as reply:
                return json.load(reply)
        except urllib.error.HTTPError as error:
            if error.code not in BUSY_CODES:
                raise
        if attempt < ATTEMPTS - 1:
            wait(FIRST_WAIT_SECONDS * 2**attempt)
    raise RuntimeError(f"Overpass stayed busy for {ATTEMPTS} attempts. Try again later.")


def fetch_all(raw_dir: Path) -> None:
    """Downloads each file that is not there yet."""
    raw_dir.mkdir(parents=True, exist_ok=True)
    for name in (*QUERIES, BUILDINGS):
        target = raw_dir / name
        if target.exists():
            print(f"{name}: already here")
            continue
        if name == BUILDINGS:
            fetch_buildings(target)
        else:
            target.write_text(json.dumps(fetch_overpass(QUERIES[name])), encoding="utf-8")
        print(f"{name}: downloaded")

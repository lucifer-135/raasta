"""Downloads roads, railways and rivers for the study box from OpenStreetMap."""

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from pathlib import Path

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
BUSY_CODES = (429, 502, 504)
FIRST_WAIT_SECONDS = 10
ATTEMPTS = 7

BOX = "26.38,80.22,26.54,80.42"
ROADS = "motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street"
QUERIES = {
    "roads.json": f'[out:json][timeout:180];way["highway"~"^({ROADS})(_link)?$"]({BOX});(._;>;);out body;',
    "rail.json": f'[out:json][timeout:90];way["railway"="rail"]({BOX});out body geom;',
    "river.json": f'[out:json][timeout:90];way["waterway"="river"]({BOX});out body geom;',
}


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
    for name, query in QUERIES.items():
        target = raw_dir / name
        if target.exists():
            print(f"{name}: already here")
            continue
        target.write_text(json.dumps(fetch_overpass(query)), encoding="utf-8")
        print(f"{name}: downloaded")

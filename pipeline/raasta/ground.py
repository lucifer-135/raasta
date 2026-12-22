"""Makes the picture that colours the ground of the 3D map: rivers and lakes, parks, and street light.

One small image holds all three, so the map reads it once for each point instead of drawing shapes.
"""

import json
import warnings
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import rasterio
from numpy.typing import NDArray
from rasterio import Affine
from rasterio.errors import NotGeoreferencedWarning
from rasterio.features import rasterize
from scipy.ndimage import distance_transform_edt, gaussian_filter

from raasta.network import to_xy

SHORE_M = 55  # the web app adds the same number, so that 0 can stand for "far from any shore"
FINER = 4  # shores are measured on cells this many times smaller, or they come out as a row of steps
LAMP_SPREAD_M = 70
BRIGHTEST_SHARE = 0.995  # the few densest blocks would leave the rest of the city dark


@dataclass(frozen=True)
class GroundShape:
    west: int
    south: int
    cell_m: int
    cols: int
    rows: int


def ground_bands(land: Path, homes: NDArray, shape: GroundShape) -> NDArray[np.uint8]:
    """Water, parks and lamp light, with the south in the first row."""
    elements = json.loads(land.read_text(encoding="utf-8"))["elements"]
    is_water = [_is_water(element["tags"]) for element in elements]
    water = [e for e, wet in zip(elements, is_water) if wet]
    parks = [e for e, wet in zip(elements, is_water) if not wet]
    return np.stack([_shore_distance(water, shape), _shore_distance(parks, shape), _lamp_light(homes, shape)])


def write_ground(path: Path, bands: NDArray[np.uint8]) -> None:
    count, height, width = bands.shape
    with warnings.catch_warnings():
        # A picture for the browser has no place on the globe, and GDAL warns about that.
        warnings.simplefilter("ignore", NotGeoreferencedWarning)
        file = rasterio.open(path, "w", driver="PNG", width=width, height=height, count=count, dtype="uint8")
    with file:
        file.write(bands[:, ::-1])
    path.with_name(path.name + ".aux.xml").unlink(missing_ok=True)


def is_mostly_water(points: NDArray, water: NDArray[np.uint8], shape: GroundShape) -> bool:
    """Whether at least half of these places lie in the water of `ground_bands`. Places outside the picture do not count."""
    col, row = (np.floor((points - [shape.west, shape.south]) / shape.cell_m).astype(int)).T
    inside = (col >= 0) & (col < shape.cols) & (row >= 0) & (row < shape.rows)
    return bool(inside.any() and np.mean(water[row[inside], col[inside]] > SHORE_M) >= 0.5)


def _is_water(tags: dict[str, str]) -> bool:
    return tags.get("natural") == "water" or tags.get("waterway") == "riverbank"


def _shore_distance(elements: list[dict], shape: GroundShape) -> NDArray[np.uint8]:
    """Metres to the nearest edge plus SHORE_M: larger inside the shapes, smaller outside."""
    cell_m = shape.cell_m / FINER
    inside = np.zeros((shape.rows * FINER, shape.cols * FINER), dtype=bool)
    grid = Affine(cell_m, 0, shape.west, 0, cell_m, shape.south)
    for element in elements:
        outer, inner = _rings(element)
        if outer:
            inside |= rasterize([_polygon(ring) for ring in outer], inside.shape, transform=grid).astype(bool)
        if inner:
            inside &= ~rasterize([_polygon(ring) for ring in inner], inside.shape, transform=grid).astype(bool)
    if not inside.any():
        return np.zeros((shape.rows, shape.cols), dtype=np.uint8)
    # The edge runs between two cells, half a cell from the middle of each.
    metres = (distance_transform_edt(inside) - distance_transform_edt(~inside)) * cell_m
    metres -= np.sign(metres) * cell_m / 2
    metres = metres.reshape(shape.rows, FINER, shape.cols, FINER).mean(axis=(1, 3))
    return np.clip(np.round(metres + SHORE_M), 0, 255).astype(np.uint8)


def _polygon(ring: NDArray) -> dict:
    return {"type": "Polygon", "coordinates": [ring.tolist()]}


def _rings(element: dict) -> tuple[list[NDArray], list[NDArray]]:
    """Closed outlines and holes. A large river arrives as many separate pieces of its banks."""
    if element["type"] == "way":
        return _join([element["geometry"]]), []
    pieces = [(m.get("role"), m["geometry"]) for m in element["members"] if m.get("geometry")]
    return _join([g for role, g in pieces if role != "inner"]), _join([g for role, g in pieces if role == "inner"])


def _join(pieces: list[list[dict]]) -> list[NDArray]:
    """Puts pieces end to end into closed rings. Pieces that never close are not areas and are left out."""
    lines = [[(p["lat"], p["lon"]) for p in piece] for piece in pieces]
    rings = []
    while lines:
        ring = lines.pop()
        while ring[0] != ring[-1]:
            following = next((line for line in lines if ring[-1] in (line[0], line[-1])), None)
            if following is None:
                break
            lines.remove(following)
            ring += (following if following[0] == ring[-1] else following[::-1])[1:]
        if ring[0] == ring[-1] and len(ring) > 3:
            lat, lon = np.array(ring).T
            rings.append(to_xy(lat, lon))
    return rings


def _lamp_light(homes: NDArray, shape: GroundShape) -> NDArray[np.uint8]:
    col, row = (np.floor((homes - [shape.west, shape.south]) / shape.cell_m).astype(int)).T
    inside = (col >= 0) & (col < shape.cols) & (row >= 0) & (row < shape.rows)
    lamps = np.zeros((shape.rows, shape.cols))
    np.add.at(lamps, (row[inside], col[inside]), 1)
    light = gaussian_filter(lamps, LAMP_SPREAD_M / shape.cell_m)
    if not light.any():
        return light.astype(np.uint8)
    brightest = np.quantile(light[light > light.max() / 255], BRIGHTEST_SHARE)
    return np.round(np.minimum(light / brightest, 1) * 255).astype(np.uint8)

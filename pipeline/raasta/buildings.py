"""Turns satellite estimates of building heights into simple blocks for the 3D map.

The heights are Google's Open Buildings 2.5D Temporal dataset, 2023. They only draw the city: the
traffic model never reads them.
"""

from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import rasterio
from numpy.typing import NDArray
from rasterio.transform import from_origin
from rasterio.warp import transform, transform_bounds
from rasterio.windows import from_bounds

from raasta.network import Network, to_xy
from raasta.population import EAST, NORTH, SOUTH, WEST, nearest_roads

_TILES = "/vsicurl/https://storage.googleapis.com/open-buildings-temporal-data/v1/geotiffs/399c4_2023_06_30/tile_{}.tif"
SOURCES = [
    _TILES.format(name)
    for name in ("0lakQm1tSfc", "HTKxeluQHfw", "rzFZSpCrr8A", "0tUgkIRM9Cc", "X-1fP-2Rnag", "Odh6pE7mWEU")
]
UTM = "EPSG:32644"
# The files hold a point every 0.5 m, but the detail in them is 4 m. Their built-in 4 m copy is a
# hundredth of the size.
PIXEL_M = 4
HEIGHT_BAND, SURE_BAND = 2, 3

SURE_ENOUGH = 0.5
LOWEST_M = 2
BLOCK_CELL_M = 28
SMALLEST_PIXELS = 6  # about 100 square metres
WIDEST_BLOCK_M = 26
ROAD_CLEARANCE_M = 4
NEAR_ROAD_M = 120
HEIGHT_STEP_M = 0.5


@dataclass(frozen=True)
class Blocks:
    """One block for every BLOCK_CELL_M square of the city that has buildings."""

    xy: NDArray[np.float64]  # (N, 2) metres east and north
    side_m: NDArray[np.float64]  # a square with the same area as the buildings
    height_m: NDArray[np.float64]  # their average height
    turn: NDArray[np.float64]  # 0 to 1 is a quarter turn, so that walls run along the nearest road


def fetch_buildings(target: Path, sources: Sequence[str] = SOURCES) -> None:
    """Reads only the study area, at 4 m, and saves height and certainty in one small file."""
    west, south, east, north = (
        PIXEL_M * round(edge / PIXEL_M) for edge in transform_bounds("EPSG:4326", UTM, WEST, SOUTH, EAST, NORTH)
    )
    merged = np.zeros((2, (north - south) // PIXEL_M, (east - west) // PIXEL_M), dtype=np.uint8)
    with ThreadPoolExecutor(len(sources)) as pool:
        for left, top, bands in pool.map(lambda source: _read_part(source, (west, south, east, north)), sources):
            row, column = round((north - top) / PIXEL_M), round((left - west) / PIXEL_M)
            merged[:, row : row + bands.shape[1], column : column + bands.shape[2]] = bands
    shape = {"width": merged.shape[2], "height": merged.shape[1], "count": 2, "dtype": "uint8", "compress": "deflate"}
    with rasterio.open(target, "w", driver="GTiff", crs=UTM, transform=from_origin(west, north, PIXEL_M, PIXEL_M), **shape) as file:
        file.write(merged)


def _read_part(source: str, box: tuple[int, int, int, int]) -> tuple[float, float, NDArray[np.uint8]]:
    """West edge, north edge, and height in half metres with certainty in percent."""
    with rasterio.open(source) as file:
        smaller = file.overviews(HEIGHT_BAND)
        factor = round(PIXEL_M / file.transform.a)
    level = {} if factor == 1 else {"overview_level": smaller.index(factor)}
    with rasterio.open(source, **level) as file:
        bounds = file.bounds
        inside = (max(box[0], bounds.left), max(box[1], bounds.bottom), min(box[2], bounds.right), min(box[3], bounds.top))
        window = from_bounds(*inside, file.transform).round_offsets().round_lengths()
        height, sure = file.read([HEIGHT_BAND, SURE_BAND], window=window)
        corner = file.window_transform(window)
    bands = np.stack([np.clip(height, 0, 127) / HEIGHT_STEP_M, np.clip(sure, 0, 1) * 100])
    return corner.c, corner.f, np.round(bands).astype(np.uint8)


def building_blocks(raster: Path, net: Network) -> Blocks:
    with rasterio.open(raster) as file:
        height, sure = file.read()
        grid = file.transform
    height = height * HEIGHT_STEP_M
    rows, columns = np.nonzero((sure >= SURE_ENOUGH * 100) & (height >= LOWEST_M))
    per_cell = BLOCK_CELL_M // PIXEL_M
    _, cell, pixels = np.unique(
        (rows // per_cell) * height.shape[1] + columns // per_cell, return_inverse=True, return_counts=True
    )
    kept = pixels >= SMALLEST_PIXELS

    def average(values: NDArray) -> NDArray[np.float64]:
        return (np.bincount(cell, values, len(pixels)) / pixels)[kept]

    east, north = grid @ np.stack([average(columns) + 0.5, average(rows) + 0.5])
    lon, lat = transform(UTM, "EPSG:4326", east, north)
    xy = to_xy(np.array(lat), np.array(lon))
    side = np.minimum(np.sqrt(pixels[kept]) * PIXEL_M, WIDEST_BLOCK_M)
    if not len(xy):
        return Blocks(xy.reshape(0, 2), side, side, side)

    roads = nearest_roads(xy, net)
    clear = side / 2 + ROAD_CLEARANCE_M
    # A block on the middle of a road is pushed to its left; any other block moves on to its own side.
    on_side = np.where(((xy - roads.point) * roads.left).sum(axis=1) < 0, -1, 1)
    beside = roads.point + roads.left * (on_side * clear)[:, None]
    direction = np.arctan2(roads.left[:, 1], roads.left[:, 0]) / (np.pi / 2)
    return Blocks(
        xy=np.where((roads.distance < clear)[:, None], beside, xy),
        side_m=side,
        height_m=average(height[rows, columns]),
        turn=np.where(roads.distance < NEAR_ROAD_M, direction % 1, 0),
    )


def write_blocks(path: Path, blocks: Blocks) -> None:
    """Eight bytes a block: east and north as whole metres, side, height in half metres, turn, and one unused."""
    rows = np.zeros(len(blocks.xy), dtype=[("at", "<i2", 2), ("side", "u1"), ("height", "u1"), ("turn", "u1"), ("free", "u1")])
    rows["at"] = np.round(blocks.xy)
    rows["side"] = np.round(blocks.side_m)
    rows["height"] = np.round(blocks.height_m / HEIGHT_STEP_M)
    rows["turn"] = np.floor(blocks.turn * 256) % 256
    path.write_bytes(rows.tobytes())

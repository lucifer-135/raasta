"""Puts the people of a population raster on the road network, and on the map as lights."""

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import rasterio
from numpy.typing import NDArray
from rasterio import Affine
from rasterio.windows import from_bounds
from scipy.spatial import cKDTree

from raasta.network import Network, to_xy

SOUTH, WEST, NORTH, EAST = 26.38, 80.22, 26.54, 80.42
ROAD_STEP_M = 5
BESIDE_ROAD_M = 10
FAR_FROM_ROADS_M = 120  # about one cell of the raster


def people_per_node(net: Network, raster: Path) -> NDArray[np.float64]:
    """Sends the people in each cell to the nearest node of the main road network."""
    people, rows, columns, transform = _cells_with_people(raster)
    lon, lat = transform @ np.stack([columns + 0.5, rows + 0.5])
    main_nodes = np.flatnonzero(net.in_main_part)
    _, nearest = cKDTree(net.node_xy[main_nodes]).query(to_xy(lat, lon))
    return np.bincount(main_nodes[nearest], weights=people, minlength=len(net.node_xy))


def home_lights(raster: Path, people_per_light: int) -> NDArray[np.float64]:
    """One point for every so many people, somewhere in the cell they live in: metres east and north.

    Walking through the running total keeps the count exact. Rounding each cell would lose most small ones.
    """
    people, rows, columns, transform = _cells_with_people(raster)
    counted = np.arange(people_per_light / 2, people.sum(), people_per_light)
    cell = np.searchsorted(np.cumsum(people), counted)
    inside = np.random.default_rng(0).uniform(size=(2, len(cell)))
    lon, lat = transform @ np.stack([columns[cell] + inside[0], rows[cell] + inside[1]])
    return to_xy(lat, lon)


@dataclass(frozen=True)
class NearestRoads:
    """For each place, the closest point on any road and the direction to the left of that road."""

    distance: NDArray[np.float64]
    point: NDArray[np.float64]
    left: NDArray[np.float64]


def nearest_roads(points: NDArray, net: Network) -> NearestRoads:
    start, end = net.node_xy[net.edges[:, 0]], net.node_xy[net.edges[:, 1]]
    steps = np.maximum(1, np.ceil(np.hypot(*(end - start).T) / ROAD_STEP_M)).astype(int)
    edge = np.repeat(np.arange(len(steps)), steps)
    step = np.arange(len(edge)) - np.repeat(np.cumsum(steps) - steps, steps)
    on_road = start[edge] + (end - start)[edge] * ((step + 0.5) / steps[edge])[:, None]

    distance, nearest = cKDTree(on_road).query(points)
    along = (end - start)[edge[nearest]]
    left = np.stack([-along[:, 1], along[:, 0]], axis=1) / np.hypot(*along.T)[:, None]
    return NearestRoads(distance, on_road[nearest], left)


def beside_roads(points: NDArray, net: Network) -> NDArray[np.float64]:
    """Moves each point to the side of the nearest road, so that the lights line the streets as homes do."""
    roads = nearest_roads(points, net)
    side = np.where(((points - roads.point) * roads.left).sum(axis=1) < 0, -1, 1)
    moved = roads.point + roads.left * (side * BESIDE_ROAD_M)[:, None]
    return np.where(roads.distance[:, None] <= FAR_FROM_ROADS_M, moved, points)


def _cells_with_people(raster: Path) -> tuple[NDArray[np.float64], NDArray, NDArray, Affine]:
    """People, row and column of every cell of the study area where somebody lives."""
    with rasterio.open(raster) as file:
        window = from_bounds(WEST, SOUTH, EAST, NORTH, file.transform).round_offsets().round_lengths()
        window = window.intersection(rasterio.windows.Window(0, 0, file.width, file.height))
        people = file.read(1, window=window, masked=True).astype(float).filled(0)
        transform = file.window_transform(window)

    rows, columns = np.nonzero(people > 0)
    return people[rows, columns], rows, columns, transform

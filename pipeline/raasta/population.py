"""Puts the people of a population raster on the road network."""

from pathlib import Path

import numpy as np
import rasterio
from numpy.typing import NDArray
from rasterio.windows import from_bounds
from scipy.spatial import cKDTree

from raasta.network import Network, to_xy

SOUTH, WEST, NORTH, EAST = 26.38, 80.22, 26.54, 80.42


def people_per_node(net: Network, raster: Path) -> NDArray[np.float64]:
    """Sends the people in each cell to the nearest node of the main road network."""
    with rasterio.open(raster) as file:
        window = from_bounds(WEST, SOUTH, EAST, NORTH, file.transform).round_offsets().round_lengths()
        window = window.intersection(rasterio.windows.Window(0, 0, file.width, file.height))
        people = file.read(1, window=window, masked=True).astype(float).filled(0)
        transform = file.window_transform(window)

    rows, columns = np.nonzero(people > 0)
    lon, lat = transform @ np.stack([columns + 0.5, rows + 0.5])
    main_nodes = np.flatnonzero(net.in_main_part)
    _, nearest = cKDTree(net.node_xy[main_nodes]).query(to_xy(lat, lon))
    return np.bincount(main_nodes[nearest], weights=people[rows, columns], minlength=len(net.node_xy))

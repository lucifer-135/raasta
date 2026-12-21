"""A 1 km square of trunk roads with known answers, 5 km west of the origin.

A-B is an underpass. A-C, C-D (a bridge) and D-B are the way round. E-F is a separate road.
The square is far from the city centre, so the central speed limit does not apply.
"""

import numpy as np
import rasterio
from rasterio.transform import from_origin

from raasta.network import to_lat_lon

CORNERS = {
    "A": (-5000, 0),
    "B": (-5000, 1000),
    "C": (-4000, 0),
    "D": (-4000, 1000),
    "E": (-7000, 0),
    "F": (-7000, 500),
}
NODE_IDS = {name: number for number, name in enumerate(CORNERS, start=1)}


def osm_node(node_id, east, north):
    return {"type": "node", "id": node_id, "lat": 26.46 + north / 111_000, "lon": 80.32 + east / 99_300}


def osm_way(way_id, names, **tags):
    return {"type": "way", "id": way_id, "nodes": [NODE_IDS[n] for n in names], "tags": tags}


def square_osm():
    nodes = [osm_node(NODE_IDS[name], *place) for name, place in CORNERS.items()]
    ways = [
        osm_way(101, "AB", highway="trunk", name="Underpass Road"),
        osm_way(102, "AC", highway="trunk"),
        osm_way(103, "CD", highway="trunk", bridge="yes", name="Square Flyover"),
        osm_way(104, "DB", highway="trunk"),
        osm_way(105, "EF", highway="residential"),
    ]
    return {"elements": nodes + ways}


def node(net, name):
    return int(np.argmin(np.hypot(*(net.node_xy - CORNERS[name]).T)))


def edge(net, first, second):
    ends = sorted((node(net, first), node(net, second)))
    return int(np.flatnonzero((net.edges == ends).all(axis=1))[0])


def track(*points):
    """A railway line through points given in metres east and north."""
    places = [osm_node(0, east, north) for east, north in points]
    geometry = [{"lat": p["lat"], "lon": p["lon"]} for p in places]
    return {"type": "way", "tags": {"railway": "rail"}, "geometry": geometry}


def write_people(path, people, west, north):
    """A small population raster with cells of 100 m, its north-west corner in metres from the origin."""
    top, left = to_lat_lon(west, north)
    bottom, right = to_lat_lon(west + 100, north - 100)
    values = np.array(people, dtype="float32")
    shape = {"height": values.shape[0], "width": values.shape[1], "count": 1, "dtype": "float32", "nodata": -99999}
    transform = from_origin(left, top, right - left, top - bottom)
    with rasterio.open(path, "w", driver="GTiff", crs="EPSG:4326", transform=transform, **shape) as file:
        file.write(values, 1)

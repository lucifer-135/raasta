"""Turns OpenStreetMap roads into a graph with lengths and travel times.

One-way rules are ignored, so the graph lets traffic run both ways on every road.
"""

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components

ORIGIN_LAT, ORIGIN_LON = 26.46, 80.32
METRES_PER_DEGREE_LAT, METRES_PER_DEGREE_LON = 111_000, 99_300
CITY_CENTRE = (26.469, 80.347)

# Journey speeds follow the survey map in the city's draft mobility plan (page 21).
SURVEY_KMH = {
    "motorway": 25,
    "trunk": 22,
    "primary": 16,
    "secondary": 15,
    "tertiary": 13,
    "unclassified": 10,
    "residential": 8,
    "living_street": 6,
}
ROAD_CLASSES = tuple(SURVEY_KMH)
LOCAL_CLASSES = ("unclassified", "residential", "living_street")
CENTRE_RADIUS_M = 1_800
CENTRE_MAX_KMH = 9

# SciPy reads a zero weight as "no road", so nodes at the same place still need a tiny travel time.
SHORTEST_MINUTES = 1e-6


@dataclass(frozen=True)
class Network:
    """Roads as a graph. N is the number of nodes and E the number of edges."""

    node_xy: NDArray[np.float64]  # (N, 2) metres east and north of the origin
    edges: NDArray[np.int64]  # (E, 2) node numbers, the lower one first
    length_m: NDArray[np.float64]
    minutes: NDArray[np.float64]
    road_class: NDArray[np.int8]  # index into ROAD_CLASSES
    is_bridge: NDArray[np.bool_]
    is_tunnel: NDArray[np.bool_]
    road_name: list[str]
    residential_m: NDArray[np.float64]  # (N,) half of each adjoining local road
    in_main_part: NDArray[np.bool_]  # (N,) connected to the largest part of the network


def to_xy(lat: ArrayLike, lon: ArrayLike) -> NDArray[np.float64]:
    """Metres east and north of the origin, on the last axis."""
    east = (np.asarray(lon, float) - ORIGIN_LON) * METRES_PER_DEGREE_LON
    north = (np.asarray(lat, float) - ORIGIN_LAT) * METRES_PER_DEGREE_LAT
    return np.stack([east, north], axis=-1)


def to_lat_lon(east: float, north: float) -> tuple[float, float]:
    return ORIGIN_LAT + north / METRES_PER_DEGREE_LAT, ORIGIN_LON + east / METRES_PER_DEGREE_LON


def load_network(path: Path) -> Network:
    return build_network(json.loads(path.read_text(encoding="utf-8")))


def build_network(osm: dict) -> Network:
    places = {e["id"]: (e["lat"], e["lon"]) for e in osm["elements"] if e["type"] == "node"}
    ways = [e for e in osm["elements"] if e["type"] == "way" and "highway" in e.get("tags", {})]
    used_ids = sorted({node_id for way in ways for node_id in way["nodes"]})
    number = {node_id: i for i, node_id in enumerate(used_ids)}
    node_xy = to_xy(*np.array([places[node_id] for node_id in used_ids]).T)

    fastest: dict[tuple[int, int], dict] = {}
    for way in ways:
        tags = way["tags"]
        road = {
            "class": ROAD_CLASSES.index(tags["highway"].removesuffix("_link")),
            "bridge": tags.get("bridge", "no") != "no",
            "tunnel": tags.get("tunnel", "no") != "no",
            "name": tags.get("name", ""),
        }
        for first, second in zip(way["nodes"], way["nodes"][1:]):
            if first == second:
                continue
            ends = tuple(sorted((number[first], number[second])))
            # ROAD_CLASSES runs from fastest to slowest, so the lower index is the faster road.
            if ends not in fastest or road["class"] < fastest[ends]["class"]:
                fastest[ends] = road

    edges = np.array(list(fastest), dtype=np.int64)
    roads = list(fastest.values())
    road_class = np.array([road["class"] for road in roads], dtype=np.int8)
    length_m = np.hypot(*(node_xy[edges[:, 0]] - node_xy[edges[:, 1]]).T)
    return Network(
        node_xy=node_xy,
        edges=edges,
        length_m=length_m,
        minutes=_travel_minutes(node_xy, edges, length_m, road_class),
        road_class=road_class,
        is_bridge=np.array([road["bridge"] for road in roads]),
        is_tunnel=np.array([road["tunnel"] for road in roads]),
        road_name=[road["name"] for road in roads],
        residential_m=_residential_metres(len(node_xy), edges, length_m, road_class),
        in_main_part=_main_part(len(node_xy), edges),
    )


def _travel_minutes(node_xy, edges, length_m, road_class) -> NDArray[np.float64]:
    kmh = np.array(list(SURVEY_KMH.values()), float)[road_class]
    from_centre = np.hypot(*(node_xy[edges].mean(axis=1) - to_xy(*CITY_CENTRE)).T)
    kmh = np.where(from_centre < CENTRE_RADIUS_M, np.minimum(kmh, CENTRE_MAX_KMH), kmh)
    return np.maximum(length_m / (kmh * 1000 / 60), SHORTEST_MINUTES)


def _residential_metres(node_count, edges, length_m, road_class) -> NDArray[np.float64]:
    is_local = np.isin(road_class, [ROAD_CLASSES.index(name) for name in LOCAL_CLASSES])
    half = np.repeat(length_m[is_local] / 2, 2)
    return np.bincount(edges[is_local].ravel(), weights=half, minlength=node_count)


def _main_part(node_count, edges) -> NDArray[np.bool_]:
    links = csr_matrix((np.ones(len(edges)), edges.T), shape=(node_count, node_count))
    _, part = connected_components(links, directed=False)
    return part == np.bincount(part).argmax()

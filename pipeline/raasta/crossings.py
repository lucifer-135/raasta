"""Finds the places where a road crosses the railway."""

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components

from raasta.network import Network, to_lat_lon, to_xy

MERGE_DISTANCE_M = 80


@dataclass(frozen=True)
class Crossing:
    id: str
    name: str
    lat: float
    lon: float
    kind: str  # "bridge", "tunnel" or "ground"
    edges: tuple[int, ...]


def find_crossings(net: Network, rail: dict) -> list[Crossing]:
    """Crossings within 80 m of each other count as one, but bridges stay apart from roads below."""
    edge_numbers, points = _edges_over_tracks(net, _track_segments(rail))
    if not len(edge_numbers):
        return []

    distance = np.hypot(*(points[:, None] - points[None]).transpose(2, 0, 1))
    on_bridge = net.is_bridge[edge_numbers]
    together = (distance < MERGE_DISTANCE_M) & (on_bridge[:, None] == on_bridge[None])
    group_count, group = connected_components(csr_matrix(together), directed=False)
    return [_make_crossing(net, edge_numbers[group == g], points[group == g]) for g in range(group_count)]


def _make_crossing(net: Network, edge_numbers: NDArray, points: NDArray) -> Crossing:
    lat, lon = to_lat_lon(*points.mean(axis=0))
    if net.is_bridge[edge_numbers].any():
        kind = "bridge"
    elif net.is_tunnel[edge_numbers].any():
        kind = "tunnel"
    else:
        kind = "ground"
    names = [net.road_name[e] for e in edge_numbers if net.road_name[e]]
    return Crossing(
        id=f"{lat:.4f}_{lon:.4f}",
        name=names[0] if names else "",
        lat=lat,
        lon=lon,
        kind=kind,
        edges=tuple(int(e) for e in edge_numbers),
    )


def _track_segments(rail: dict) -> NDArray[np.float64]:
    """Every straight piece of track, as (pieces, 2 ends, 2 coordinates)."""
    pieces = []
    for way in rail["elements"]:
        if way.get("tags", {}).get("railway") != "rail" or "geometry" not in way:
            continue
        line = to_xy([p["lat"] for p in way["geometry"]], [p["lon"] for p in way["geometry"]])
        pieces.append(np.stack([line[:-1], line[1:]], axis=1))
    return np.concatenate(pieces)


def _edges_over_tracks(net: Network, tracks: NDArray) -> tuple[NDArray, NDArray]:
    """The edges that cross a track, and where each one first does."""
    start, end = net.node_xy[net.edges[:, 0]], net.node_xy[net.edges[:, 1]]
    low, high = np.minimum(start, end), np.maximum(start, end)
    crossing_point: dict[int, NDArray] = {}
    for track_start, track_end in tracks:
        box_low, box_high = np.minimum(track_start, track_end), np.maximum(track_start, track_end)
        near = np.flatnonzero(((low <= box_high) & (high >= box_low)).all(axis=1))
        road, rail = end[near] - start[near], track_end - track_start
        offset = track_start - start[near]
        with np.errstate(divide="ignore", invalid="ignore"):  # parallel lines never meet
            slope = _cross(road, rail)
            along_road, along_rail = _cross(offset, rail) / slope, _cross(offset, road) / slope
            meets = (along_road >= 0) & (along_road <= 1) & (along_rail >= 0) & (along_rail <= 1)
        for e, share in zip(near[meets], along_road[meets]):
            crossing_point.setdefault(int(e), start[e] + share * (end[e] - start[e]))
    numbers = np.array(sorted(crossing_point), dtype=np.int64)
    return numbers, np.array([crossing_point[e] for e in numbers])


def _cross(a: NDArray, b: NDArray) -> NDArray:
    return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]

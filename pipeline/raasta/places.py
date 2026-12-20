"""Loads the hand-made inputs: flooded spots, storms, bridges, junction counts and reported jams."""

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from numpy.typing import NDArray

from raasta.network import Network, to_xy

CLOSING_DEPTH_CM = 30


@dataclass(frozen=True)
class Spot:
    id: str
    name_en: str
    name_hi: str
    aliases: tuple[str, ...]
    confidence: str  # "exact", "street" or "area"
    outline: NDArray[np.float64]  # (corners, 2) metres east and north of the origin
    edges: NDArray[np.int64]


@dataclass(frozen=True)
class SpotReport:
    spot_id: str
    barricaded: bool
    depth_cm: float | None
    evidence: str
    source_url: str

    @property
    def closed(self) -> bool:
        return self.barricaded or (self.depth_cm is not None and self.depth_cm >= CLOSING_DEPTH_CM)


@dataclass(frozen=True)
class Storm:
    id: str  # its date
    title: str
    source_url: str
    reports: tuple[SpotReport, ...]


@dataclass(frozen=True)
class NamedBridge:
    id: str
    name: str
    reported_as: str
    xy: NDArray[np.float64]


@dataclass(frozen=True)
class JunctionCount:
    name: str
    xy: NDArray[np.float64]
    thousand_pcu: float


@dataclass(frozen=True)
class JamPlace:
    id: str
    name: str
    line: NDArray[np.float64]  # (points, 2) one point for a junction, several for a stretch
    evidence: str


@dataclass(frozen=True)
class Places:
    spots: dict[str, Spot]
    storms: dict[str, Storm]
    bridges: dict[str, NamedBridge]
    junctions: list[JunctionCount]
    jams: list[JamPlace]


def load_places(data_dir: Path, net: Network) -> Places:
    spots = {}
    for feature in _read(data_dir / "spots.geojson")["features"]:
        spot = _make_spot(feature, net)
        spots[spot.id] = spot
    storms = {item["id"]: _make_storm(item, spots) for item in _read(data_dir / "storms.json")["storms"]}
    bridges = [
        NamedBridge(b["id"], b["name"], b["reportedAs"], to_xy(b["lat"], b["lon"]))
        for b in _read(data_dir / "bridges.json")["bridges"]
    ]
    junctions = [
        JunctionCount(j["name"], to_xy(j["lat"], j["lon"]), j["thousandPcu"])
        for j in _read(data_dir / "junction_counts.json")["junctions"]
    ]
    jams = [
        JamPlace(p["id"], p["name"], to_xy(*np.array(p["line"], float).T), p["evidence"])
        for p in _read(data_dir / "jams_2025_09_08.json")["places"]
    ]
    return Places(spots, storms, {b.id: b for b in bridges}, junctions, jams)


def _read(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _make_spot(feature: dict, net: Network) -> Spot:
    details = feature["properties"]
    lon, lat = np.array(feature["geometry"]["coordinates"][0], float).T
    outline = to_xy(lat, lon)
    middles = net.node_xy[net.edges].mean(axis=1)
    edges = np.flatnonzero(_inside(middles, outline) & ~net.is_bridge)
    if not len(edges):
        raise ValueError(f"Spot '{details['id']}' has no road that can flood inside its outline.")
    return Spot(
        id=details["id"],
        name_en=details["nameEn"],
        name_hi=details["nameHi"],
        aliases=tuple(details["aliases"]),
        confidence=details["confidence"],
        outline=outline,
        edges=edges,
    )


def _make_storm(item: dict, spots: dict[str, Spot]) -> Storm:
    if not item["sourceUrl"].startswith("https://"):
        raise ValueError(f"Storm {item['id']}: the source must be an https address.")
    reports = []
    for entry in item["reports"]:
        if entry["spotId"] not in spots:
            raise ValueError(f"Storm {item['id']} names an unknown spot: '{entry['spotId']}'.")
        reports.append(
            SpotReport(
                spot_id=entry["spotId"],
                barricaded=entry["barricaded"],
                depth_cm=entry["depthCm"],
                evidence=entry["evidence"],
                source_url=item["sourceUrl"],
            )
        )
    return Storm(item["id"], item["title"], item["sourceUrl"], tuple(reports))


def _inside(points: NDArray, outline: NDArray) -> NDArray[np.bool_]:
    """Counts how often a line running east from each point meets the outline. Odd means inside."""
    inside = np.zeros(len(points), bool)
    for (east_1, north_1), (east_2, north_2) in zip(outline, outline[1:]):
        if north_1 == north_2:
            continue
        spans = (north_1 > points[:, 1]) != (north_2 > points[:, 1])
        meets_at = east_1 + (points[:, 1] - north_1) / (north_2 - north_1) * (east_2 - east_1)
        inside ^= spans & (points[:, 0] < meets_at)
    return inside

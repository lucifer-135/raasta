"""Writes the files the browser shows. Every figure is calculated here, ahead of time.

The map shows the average of the four traffic settings. Words such as "agreed" need all four.
"""

import json
import math
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from numpy.typing import NDArray

from raasta.buildings import building_blocks, write_blocks
from raasta.checks import PEOPLE_RASTER, SEED, City, carriageway_share
from raasta.fetch import BUILDINGS
from raasta.ground import GroundShape, ground_bands, is_mostly_water, write_ground
from raasta.network import ROAD_CLASSES, Network, to_xy
from raasta.population import beside_roads, home_lights
from raasta.scenarios import JUHI_ONLY, NORMAL, Job, run_many, storm_state
from raasta.trips import SETTINGS, RoadState, RunResult, shortest_paths

SAMPLES = 60
TRIP_COUNT = 120
TRIP_POINTS = 32
TRIPS_PER_DESTINATION = 3
DESTINATION_ATTEMPTS = 400
CELL_M = 250
PEOPLE_PER_LIGHT = 100
GROUND_CELL_M = 20
GROUND_MARGIN_M = 1500  # the map slopes the raised ground down to nothing in this strip
SOUTH_WEST, NORTH_EAST = (26.38, 80.22), (26.54, 80.42)
MAIN_ROADS = ROAD_CLASSES.index("tertiary")
ROUTE_SETTING = SETTINGS[0]  # best_fit draws the sample trips

AFTER_RESULT = {
    "bridges": "The pre-set target failed. On 21 December 2026 the project kept the map and states only the claims that passed.",
}


@dataclass(frozen=True)
class Layout:
    """How results on the network become the roads and grid cells the browser draws."""

    road_edges: list[NDArray[np.int64]]
    road_paths: list[NDArray[np.int64]]  # node numbers along each road
    street_paths: list[NDArray[np.int64]]
    cell_of_node: NDArray[np.int64]  # -1 outside the grid
    west: int
    south: int
    cols: int
    rows: int


def make_layout(net: Network, flooded_edges: NDArray | None = None) -> Layout:
    """Roads are main roads and every road that floods. All other roads are background streets."""
    is_road = net.road_class <= MAIN_ROADS
    if flooded_edges is not None:
        is_road[flooded_edges] = True
    road_chains = _chains(net, np.flatnonzero(is_road), split_on_change=True)
    street_chains = _chains(net, np.flatnonzero(~is_road), split_on_change=False)

    west, south = np.floor(to_xy(*SOUTH_WEST)).astype(int)
    east, north = np.ceil(to_xy(*NORTH_EAST)).astype(int)
    cols, rows = math.ceil((east - west) / CELL_M), math.ceil((north - south) / CELL_M)
    col = np.floor((net.node_xy[:, 0] - west) / CELL_M).astype(int)
    row = np.floor((net.node_xy[:, 1] - south) / CELL_M).astype(int)
    inside = (col >= 0) & (col < cols) & (row >= 0) & (row < rows)
    return Layout(
        road_edges=[edges for edges, _ in road_chains],
        road_paths=[nodes for _, nodes in road_chains],
        street_paths=[nodes for _, nodes in street_chains],
        cell_of_node=np.where(inside, row * cols + col, -1),
        west=int(west),
        south=int(south),
        cols=cols,
        rows=rows,
    )


def run_data(layout: Layout, results: list[RunResult], normal: list[RunResult], trips: list[NDArray]) -> dict:
    """One run, averaged over the settings. `results` and `normal` hold one result per setting."""
    share = np.mean([r.edge_share for r in results], axis=0)
    delay = np.mean([_delay_by_cell(layout, r, n) for r, n in zip(results, normal)], axis=0)
    return {
        "flow": [int(round(float(share[edges].mean()) * 100)) for edges in layout.road_edges],
        "delay": np.round(np.clip(delay, 0, None) * 10).astype(int).tolist(),
        "meanMinutes": round(float(np.mean([r.mean_minutes for r in results])), 2),
        "trips": [_flat(points) for points in trips],
    }


def bridge_agreed(gains: list[float], ranks: list[int]) -> bool:
    """A bridge is a finding only if it gains traffic and ranks in the top three in every setting."""
    return all(g > 0 for g in gains) and all(r <= 3 for r in ranks)


def export_all(
    city: City,
    homes: NDArray,
    destinations: NDArray,
    out_dir: Path,
    samples: int = SAMPLES,
    workers: int = 6,
    trip_count: int = TRIP_COUNT,
) -> None:
    net, places = city.net, city.places
    layout = export_city(city, out_dir)

    cases = [(NORMAL, None), (JUHI_ONLY, None)]
    for storm in places.storms.values():
        cases += [(storm.id, None), *((storm.id, report.spot_id) for report in storm.reports)]
    jobs = [Job(scenario, fixed, setting, SEED, samples) for scenario, fixed in cases for setting in SETTINGS]
    results = run_many(jobs, homes, destinations, city.data_dir, workers)
    by_case = {case: [results[Job(*case, s, SEED, samples)] for s in SETTINGS] for case in cases}

    normal_state = storm_state(net, places, NORMAL)
    for scenario in [JUHI_ONLY, *places.storms]:
        fixes = [r.spot_id for r in places.storms[scenario].reports] if scenario in places.storms else []
        states = {None: storm_state(net, places, scenario), **{f: storm_state(net, places, scenario, f) for f in fixes}}
        pairs = pick_trips(net, homes, destinations, normal_state, states[None], trip_count)

        def run(case: tuple[str, str | None], state: RoadState) -> dict:
            return run_data(layout, by_case[case], by_case[NORMAL, None], trip_points(net, state, pairs))

        stormy, normal = by_case[scenario, None], by_case[NORMAL, None]
        storm_runs = {
            "stormId": scenario,
            "normal": run((NORMAL, None), normal_state),
            "storm": run((scenario, None), states[None]),
            "fixes": {f: run((scenario, f), states[f]) for f in fixes},
            "bridges": _bridge_results(city, stormy, normal),
            "repairs": _repair_results(stormy, {f: by_case[scenario, f] for f in fixes}),
        }
        _write(out_dir / "runs" / f"{scenario}.json", storm_runs)

    checks = json.loads((city.data_dir / "checks.json").read_text(encoding="utf-8"))
    _write(out_dir / "checks.json", [c | ({"afterResult": AFTER_RESULT[c["id"]]} if c["id"] in AFTER_RESULT else {}) for c in checks])


def export_city(city: City, out_dir: Path) -> Layout:
    """Writes the files that do not depend on any traffic run: city.json, ground.png and buildings.bin."""
    flooded = np.unique(np.concatenate([spot.edges for spot in city.places.spots.values()]))
    layout = make_layout(city.net, flooded)
    raw = city.data_dir / "raw"
    homes = beside_roads(home_lights(city.data_dir / PEOPLE_RASTER, PEOPLE_PER_LIGHT), city.net)
    ground = GroundShape(
        west=layout.west - GROUND_MARGIN_M,
        south=layout.south - GROUND_MARGIN_M,
        cell_m=GROUND_CELL_M,
        cols=(layout.cols * CELL_M + 2 * GROUND_MARGIN_M) // GROUND_CELL_M,
        rows=(layout.rows * CELL_M + 2 * GROUND_MARGIN_M) // GROUND_CELL_M,
    )
    bands = ground_bands(raw / "land.json", homes, ground)
    _write(out_dir / "city.json", _city_json(city, layout, homes, ground, bands[0]))
    write_ground(out_dir / "ground.png", bands)
    write_blocks(out_dir / "buildings.bin", building_blocks(raw / BUILDINGS, city.net))
    return layout


def pick_trips(
    net: Network, homes: NDArray, destinations: NDArray, normal: RoadState, flooded: RoadState, count: int
) -> list[tuple[int, int]]:
    """Sample trips whose route changes in the flood. If too few change, the list repeats them."""
    rng = np.random.default_rng(SEED)
    homes = np.where(net.in_main_part, homes, 0)
    attraction = np.where(net.in_main_part, destinations, 0)
    attraction = attraction / attraction.sum()
    changed: list[tuple[int, int]] = []
    unchanged: list[tuple[int, int]] = []
    for _ in range(DESTINATION_ATTEMPTS):
        if len(changed) >= count:
            break
        destination = int(rng.choice(len(attraction), p=attraction))
        weight = homes * np.exp(-np.hypot(*(net.node_xy - net.node_xy[destination]).T) / ROUTE_SETTING.decay_m)
        before = shortest_paths(net, normal, normal.minutes, destination)[1]
        after = shortest_paths(net, flooded, flooded.minutes, destination)[1]
        for home in rng.choice(len(weight), TRIPS_PER_DESTINATION, p=weight / weight.sum()):
            pair = (int(home), destination)
            same = np.array_equal(_route(before, *pair), _route(after, *pair))
            (unchanged if same else changed).append(pair)
    chosen = changed or unchanged
    return [chosen[i % len(chosen)] for i in range(count)]


def trip_points(net: Network, state: RoadState, pairs: list[tuple[int, int]]) -> list[NDArray]:
    """Each trip's route in this state, as the 32 points that follow its roads most closely."""
    trees = {d: shortest_paths(net, state, state.minutes, d)[1] for d in {d for _, d in pairs}}
    return [_shape_points(net.node_xy[_route(trees[destination], home, destination)]) for home, destination in pairs]


def _route(towards: NDArray, home: int, destination: int) -> NDArray[np.int64]:
    """Nodes from home to destination. A home that is cut off stays where it is."""
    nodes = [home]
    while nodes[-1] != destination:
        following = int(towards[nodes[-1]])
        if following < 0:
            return np.array([home])
        nodes.append(following)
    return np.array(nodes)


def _shape_points(line: NDArray) -> NDArray:
    """Reduces a route to TRIP_POINTS points, adding each time the one the drawn line misses by most.

    Evenly spaced points cut the corners of a typical trip by up to 150 m, which draws traffic
    across houses and beside the bridges it uses.
    """
    if len(line) == 1:
        return np.repeat(line, TRIP_POINTS, axis=0)
    kept = [0, len(line) - 1]
    misses = [_largest_miss(line, *kept)]  # one (distance, node) for each gap between kept nodes
    while len(kept) < min(TRIP_POINTS, len(line)):
        gap = max(range(len(misses)), key=lambda i: misses[i][0])
        node = misses[gap][1]
        misses[gap : gap + 1] = [_largest_miss(line, kept[gap], node), _largest_miss(line, node, kept[gap + 1])]
        kept.insert(gap + 1, node)
    points = [line[node].astype(float) for node in kept]
    while len(points) < TRIP_POINTS:  # a short route has fewer nodes than points to give
        gap = max(range(len(points) - 1), key=lambda i: math.dist(points[i], points[i + 1]))
        points.insert(gap + 1, (points[gap] + points[gap + 1]) / 2)
    return np.array(points)


def _largest_miss(line: NDArray, first: int, last: int) -> tuple[float, int]:
    """The node between two others that lies furthest from the straight line joining them."""
    between = line[first + 1 : last]
    if len(between) == 0:
        return -1.0, first
    start, step = line[first], line[last] - line[first]
    length = max(float(step @ step), 1e-9)
    along = np.clip((between - start) @ step / length, 0, 1)
    misses = np.hypot(*(between - start - along[:, None] * step).T)
    worst = int(misses.argmax())
    return float(misses[worst]), first + 1 + worst


def _bridge_results(city: City, stormy: list[RunResult], normal: list[RunResult]) -> list[dict]:
    bridges = [c for c in city.crossings if c.kind == "bridge"]
    gains = np.array(
        [[carriageway_share(city.net, s.edge_share - n.edge_share, c) for c in bridges] for s, n in zip(stormy, normal)]
    )
    ranks = (-gains).argsort(axis=1).argsort(axis=1) + 1
    order = np.argsort(-gains.mean(axis=0), kind="stable")
    return [
        {
            "id": bridges[i].id,
            "gain": [round(float(g), 2) for g in gains[:, i]],
            "rank": ranks[:, i].tolist(),
            "agreed": bridge_agreed(gains[:, i].tolist(), ranks[:, i].tolist()),
        }
        for i in order
    ]


def _repair_results(stormy: list[RunResult], fixed: dict[str, list[RunResult]]) -> list[dict]:
    saved = {spot: [s.mean_minutes - f.mean_minutes for s, f in zip(stormy, runs)] for spot, runs in fixed.items()}
    first = [max(saved, key=lambda spot: saved[spot][i]) for i in range(len(stormy))] if saved else []
    return [
        {"spotId": spot, "saved": [round(v, 3) for v in saved[spot]], "agreedFirst": all(f == spot for f in first)}
        for spot in sorted(saved, key=lambda spot: -float(np.mean(saved[spot])))
    ]


def _delay_by_cell(layout: Layout, result: RunResult, normal: RunResult) -> NDArray[np.float64]:
    """Average added minutes for the homes in each cell."""
    has_homes = (result.home_weight > 0) & (layout.cell_of_node >= 0)
    cells = layout.cell_of_node[has_homes]
    weight = result.home_weight[has_homes]
    added = (result.home_minutes - normal.home_minutes)[has_homes]
    size = layout.cols * layout.rows
    total = np.bincount(cells, weight * added, size)
    weights = np.bincount(cells, weight, size)
    return np.divide(total, weights, out=np.zeros(size), where=weights > 0)


def _city_json(city: City, layout: Layout, homes: NDArray, ground: GroundShape, water: NDArray) -> dict:
    net, places, raw = city.net, city.places, city.data_dir / "raw"
    roads_file = json.loads((raw / "roads.json").read_text(encoding="utf-8"))
    xy = net.node_xy
    return {
        "osmTime": roads_file.get("osm3s", {}).get("timestamp_osm_base", ""),
        "roads": [
            {
                "id": i,
                "cls": ROAD_CLASSES[int(net.road_class[edges].min())],
                "name": next((net.road_name[e] for e in edges if net.road_name[e]), ""),
                "path": _flat(xy[nodes]),
            }
            for i, (edges, nodes) in enumerate(zip(layout.road_edges, layout.road_paths))
        ],
        "streets": [_flat(xy[nodes]) for nodes in layout.street_paths],
        # Yard, siding and spur tracks bunch into a dark mass on the map and carry no through traffic.
        "rail": _lines(raw / "rail.json", lambda tags: tags.get("railway") == "rail" and "service" not in tags),
        # A wide river is already in the picture of the ground, as an area.
        "river": [
            line
            for line in _lines(raw / "river.json", lambda tags: "waterway" in tags)
            if not is_mostly_water(np.reshape(line, (-1, 2)), water, ground)
        ],
        "homes": {
            "peoplePerLight": PEOPLE_PER_LIGHT,
            "at": _flat(homes),
        },
        "grid": {"west": layout.west, "south": layout.south, "cellM": CELL_M, "cols": layout.cols, "rows": layout.rows},
        "ground": {"west": ground.west, "south": ground.south, "cellM": ground.cell_m, "cols": ground.cols, "rows": ground.rows},
        "bridges": [
            {
                "id": c.id,
                "name": places.bridges[c.id].name if c.id in places.bridges else c.name,
                "at": _flat(to_xy(c.lat, c.lon)[None]),
                # The name the news report used, or None if it did not name this bridge.
                "reportedAs": places.bridges[c.id].reported_as if c.id in places.bridges else None,
            }
            for c in city.crossings
            if c.kind == "bridge"
        ],
        "spots": [
            {
                "id": s.id,
                "nameEn": s.name_en,
                "nameHi": s.name_hi,
                "aliases": list(s.aliases),
                "confidence": s.confidence,
                "outline": _flat(s.outline),
                # The flooded roads themselves. Main roads run on past the outline, so colouring
                # a whole main road would show far more flooding than was reported.
                "lines": [_flat(xy[nodes]) for _, nodes in _chains(net, s.edges, split_on_change=False)],
                "stormCount": sum(any(r.spot_id == s.id for r in storm.reports) for storm in places.storms.values()),
            }
            for s in places.spots.values()
        ],
        "storms": [
            {
                "id": storm.id,
                "title": storm.title,
                "reports": [
                    {"spotId": r.spot_id, "closed": r.closed, "evidence": r.evidence, "sourceUrl": r.source_url}
                    for r in storm.reports
                ],
            }
            for storm in places.storms.values()
        ],
    }


def _chains(net: Network, edges: NDArray, split_on_change: bool) -> list[tuple[NDArray, NDArray]]:
    """Joins edges into longer lines that end at junctions, dead ends, or a change of road."""
    touching: dict[int, list[int]] = {}
    for e in edges.tolist():
        for end in net.edges[e].tolist():
            touching.setdefault(end, []).append(e)

    def kind(e: int) -> tuple:
        return (int(net.road_class[e]), net.road_name[e]) if split_on_change else ()

    def passes_through(node: int) -> bool:
        joined = touching[node]
        return len(joined) == 2 and kind(joined[0]) == kind(joined[1])

    used: set[int] = set()
    chains = []

    def follow(start: int, first_edge: int) -> None:
        nodes, chain, node, e = [start], [], start, first_edge
        while e not in used:
            used.add(e)
            chain.append(e)
            a, b = net.edges[e].tolist()
            node = b if node == a else a
            nodes.append(node)
            if not passes_through(node):
                break
            e = next(x for x in touching[node] if x != e)
        chains.append((np.array(chain), np.array(nodes)))

    starts = [n for n in touching if not passes_through(n)]
    for start in starts:
        for e in touching[start]:
            if e not in used:
                follow(start, e)
    for e in edges.tolist():  # closed loops have no start
        if e not in used:
            follow(int(net.edges[e, 0]), e)
    return chains


def _lines(path: Path, keep: Callable[[dict], bool]) -> list[list[int]]:
    elements = json.loads(path.read_text(encoding="utf-8"))["elements"]
    return [
        _flat(to_xy([p["lat"] for p in way["geometry"]], [p["lon"] for p in way["geometry"]]))
        for way in elements
        if keep(way.get("tags", {})) and "geometry" in way
    ]


def _flat(points: NDArray) -> list[int]:
    return np.round(np.asarray(points)).astype(int).ravel().tolist()


def _write(path: Path, content: dict | list) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(content, ensure_ascii=False, allow_nan=False, separators=(",", ":")), encoding="utf-8")

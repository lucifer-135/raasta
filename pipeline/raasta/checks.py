"""Tests the model against news reports and traffic counts. Two of the checks are the stop rule.

Nothing in this file may be adjusted to make a check pass.
"""

import itertools
import json
from collections.abc import Callable, Mapping, Sequence
from dataclasses import asdict, dataclass, replace
from pathlib import Path

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.stats import spearmanr

from raasta.crossings import Crossing, find_crossings
from raasta.network import ROAD_CLASSES, Network, load_network, to_xy
from raasta.places import Places, load_places
from raasta.population import people_per_node
from raasta.scenarios import JUHI, JUHI_ONLY, NORMAL, Job, run_many, storm_state
from raasta.trips import SETTINGS, RoadState, Setting, shortest_paths

SEED, SAMPLES = 20261222, 180
STORM = "2025-09-08"
PEOPLE_RASTER = Path("raw") / "ind_ppp_2020_constrained.tif"
HOMES = "worldpop"  # scored 0.429 on unseen junctions, against 0.414 for road length

GATE_BRIDGES = ("naya", "govindnagar")
THIRD_BRIDGE = "jhakarkati"
AFIM_KOTHI, TRANSPORT_NAGAR = (26.4557, 80.3339), (26.4457, 80.3290)

GRID = [
    Setting(f"noise {noise}, highway {highway}, centre {centre}, decay {decay}", noise, highway, centre, decay)
    for noise, highway, centre, decay in itertools.product((0, 0.4, 0.8), (0, 0.25), (0, 8, 25), (3_000, 7_000))
]
JUNCTION_RADIUS_M = 220

JAM_RADIUS_M, CONTROL_DISTANCE_M, CONTROL_SPACING_M = 200, 500, 400
MAIN_ROADS = ROAD_CLASSES.index("tertiary")
SHUFFLES = 10_000


@dataclass(frozen=True)
class Check:
    id: str
    claim: str
    method: str
    target: str
    result: str
    passed: bool
    gate: bool  # part of the stop rule
    details: dict


@dataclass(frozen=True)
class City:
    data_dir: Path
    net: Network
    places: Places
    crossings: list[Crossing]


def load_city(data_dir: Path) -> City:
    net = load_network(data_dir / "raw" / "roads.json")
    places = load_places(data_dir, net)
    rail = json.loads((data_dir / "raw" / "rail.json").read_text(encoding="utf-8"))
    return City(data_dir, net, places, _with_known_names(find_crossings(net, rail), places))


def homes_from(city: City, source: str) -> NDArray[np.float64]:
    if source == "worldpop":
        return people_per_node(city.net, city.data_dir / PEOPLE_RASTER)
    return city.net.residential_m


def run_checks(data_dir: Path, only: str | None = None) -> list[Check]:
    """Runs the checks, and saves them next to the results of earlier runs."""
    city = load_city(data_dir)
    checks: dict[str, Callable[[City], Check]] = {
        "junctions": check_junctions,
        "bridges": check_bridges,
        "first_repair": check_first_repair,
        "jams": check_jams,
    }
    done = [run(city) for check_id, run in checks.items() if only in (None, check_id)]
    target = data_dir / "checks.json"
    saved = {c["id"]: c for c in json.loads(target.read_text(encoding="utf-8"))} if target.exists() else {}
    saved |= {check.id: asdict(check) for check in done}
    text = json.dumps([saved[i] for i in checks if i in saved], ensure_ascii=False, indent=2)
    target.write_text(text + "\n", encoding="utf-8", newline="\n")
    return done


def check_bridges(city: City) -> Check:
    scenarios = (NORMAL, JUHI_ONLY, STORM)
    runs = _run(city, [(scenario, None, setting) for scenario in scenarios for setting in SETTINGS])
    rankings, gains = {}, {}
    for scenario, setting in itertools.product((JUHI_ONLY, STORM), SETTINGS):
        normal, flooded = runs[NORMAL, None, setting].edge_share, runs[scenario, None, setting].edge_share
        rankings[scenario, setting.name] = rank_bridges(city.net, normal, flooded, city.crossings)
        gain = {c.id: carriageway_share(city.net, flooded - normal, c) for c in _bridges(city.crossings)}
        gains[f"{scenario} {setting.name}"] = {i: round(gain[i], 2) for i in rankings[scenario, setting.name][:5]}

    underpass = city.places.spots[JUHI].outline[:-1].mean(axis=0)
    by_distance = sorted(_bridges(city.crossings), key=lambda c: np.hypot(*(to_xy(c.lat, c.lon) - underpass)))
    closed = storm_state(city.net, city.places, JUHI_ONLY)
    diversion = crossings_on_route(city.net, closed, city.crossings, to_xy(*AFIM_KOTHI), to_xy(*TRANSPORT_NAGAR))
    check = bridge_check(rankings, [c.id for c in by_distance[:3]], diversion)
    return replace(check, details=check.details | {"largestGains": gains})


def bridge_check(
    rankings: Mapping[tuple[str, str], list[str]], nearest_three: list[str], diversion: list[str]
) -> Check:
    agrees = {key: set(GATE_BRIDGES) <= set(ranking[:3]) for key, ranking in rankings.items()}
    named = {*GATE_BRIDGES, THIRD_BRIDGE}
    return Check(
        id="bridges",
        claim="When Juhi Khalwa closes, traffic moves to Naya and Govindnagar flyovers",
        method="Rank all railway bridges by the traffic they gain, with only Juhi Khalwa closed and in the whole storm",
        target="Both are in the top three in all four settings",
        result=f"Both are in the top three in {sum(agrees.values())} of {len(agrees)} runs",
        passed=all(agrees.values()),
        gate=True,
        details={
            "topThree": {" ".join(key): ranking[:3] for key, ranking in rankings.items()},
            "jhakarkatiRank": {" ".join(key): ranking.index(THIRD_BRIDGE) + 1 for key, ranking in rankings.items()},
            "nearestThree": nearest_three,
            "namedBridgesFoundByNearestThree": len(named & set(nearest_three)),
            "november2026Diversion": diversion,
            "november2026DiversionMatches": diversion == [THIRD_BRIDGE, "naya"],
        },
    )


def rank_bridges(net: Network, normal: NDArray, flooded: NDArray, crossings: Sequence[Crossing]) -> list[str]:
    """Bridge ids, starting with the one that gains the most traffic."""
    gain = {c.id: carriageway_share(net, flooded - normal, c) for c in _bridges(crossings)}
    return sorted(gain, key=gain.__getitem__, reverse=True)


def carriageway_share(net: Network, edge_share: NDArray, crossing: Crossing) -> float:
    """Traffic over a crossing. Edges joined end to end carry the same vehicles, so they count once."""
    ends = net.edges[list(crossing.edges)]
    touching = (ends[:, None, :, None] == ends[None, :, None, :]).any(axis=(2, 3))
    count, carriageway = connected_components(csr_matrix(touching), directed=False)
    share = edge_share[list(crossing.edges)]
    return float(sum(max(share[carriageway == i], key=abs) for i in range(count)))


def crossings_on_route(
    net: Network, state: RoadState, crossings: Sequence[Crossing], start: NDArray, end: NDArray
) -> list[str]:
    """Railway crossings on the fastest route, in order."""
    origin, destination = (_nearest_main_node(net, place) for place in (start, end))
    _, towards = shortest_paths(net, state, state.minutes, destination)
    crossing_at = {tuple(net.edges[e]): c.id for c in crossings for e in c.edges}
    passed: list[str] = []
    node = origin
    while node != destination:
        following = int(towards[node])
        if following < 0:
            return []
        crossing_id = crossing_at.get((min(node, following), max(node, following)))
        if crossing_id and crossing_id not in passed:
            passed.append(crossing_id)
        node = following
    return passed


def check_first_repair(city: City) -> Check:
    spots = [report.spot_id for report in city.places.storms[STORM].reports]
    cases = [(NORMAL, None), (STORM, None), *((STORM, spot) for spot in spots)]
    runs = _run(city, [(*case, setting) for case in cases for setting in SETTINGS])
    minutes = {key: run.mean_minutes for key, run in runs.items()}
    return first_repair_check(
        {s.name: {spot: minutes[STORM, spot, s] for spot in spots} for s in SETTINGS},
        normal={s.name: minutes[NORMAL, None, s] for s in SETTINGS},
        flooded={s.name: minutes[STORM, None, s] for s in SETTINGS},
        length_km={spot: float(city.net.length_m[city.places.spots[spot].edges].sum()) / 1000 for spot in spots},
    )


def first_repair(minutes_by_fix: Mapping[str, float]) -> str:
    """The spot whose repair leaves the shortest average trip."""
    return min(minutes_by_fix, key=minutes_by_fix.__getitem__)


def first_repair_check(
    minutes_by_fix: Mapping[str, Mapping[str, float]],
    normal: Mapping[str, float],
    flooded: Mapping[str, float],
    length_km: Mapping[str, float],
) -> Check:
    by_setting = {}
    for setting, minutes in minutes_by_fix.items():
        removed = {spot: flooded[setting] - left for spot, left in minutes.items()}
        per_km = {spot: removed[spot] / length_km[spot] for spot in removed}
        by_setting[setting] = {
            "normalMinutes": round(normal[setting], 2),
            "floodedMinutes": round(flooded[setting], 2),
            "firstRepair": first_repair(minutes),
            "shareOfDelay": round(removed[JUHI] / (flooded[setting] - normal[setting]), 3),
            "minutesRemoved": _largest(removed),
            "minutesRemovedPerKm": _largest(per_km),
        }
    agrees = [result["firstRepair"] == JUHI for result in by_setting.values()]
    shares = [result["shareOfDelay"] * 100 for result in by_setting.values()]
    return Check(
        id="first_repair",
        claim="Juhi Khalwa is the first place to repair",
        method="Repair one flooded spot at a time on 8 September 2025 and compare the average trip time",
        target="Its repair removes the most delay of any single spot, in all four settings",
        result=f"First in {sum(agrees)} of {len(agrees)} settings. It removes {min(shares):.0f} to {max(shares):.0f}% of the delay",
        passed=all(agrees),
        gate=True,
        details={"bySetting": by_setting},
    )


def check_junctions(city: City) -> Check:
    score = {source: _score_on_unseen_junctions(city, source) for source in ("worldpop", "roads")}
    chosen = score[HOMES]
    return Check(
        id="junctions",
        claim="Busy junctions in the model are busy in the city's own counts",
        method="Choose the best of 36 settings on 8 of the 15 counted junctions, then compare ranks on the other 7. "
        "Repeat with 400 random splits",
        target="A median rank correlation of at least 0.4",
        result=f"Median {chosen['median']:.2f}, with half of the splits between {chosen['lower']:.2f} and {chosen['upper']:.2f}",
        passed=chosen["median"] >= 0.4,
        gate=False,
        details={"homes": HOMES, "byHomes": score, "counts": "Read from a chart in an undated draft plan, probably from about 2010"},
    )


def _score_on_unseen_junctions(city: City, source: str) -> dict[str, float]:
    jobs = [Job(NORMAL, None, setting, seed, 30) for setting in GRID for seed in (1, 2)]
    runs = run_many(jobs, homes_from(city, source), city.net.residential_m, city.data_dir)
    counted = np.array([junction.thousand_pcu for junction in city.places.junctions])
    modelled = np.array(
        [_junction_traffic(city, runs[first].edge_share + runs[second].edge_share) for first, second in zip(jobs[::2], jobs[1::2])]
    )
    rng = np.random.default_rng(0)
    scores = []
    for _ in range(400):
        shuffled = rng.permutation(len(counted))
        seen, unseen = shuffled[:8], shuffled[8:]
        best = max(range(len(GRID)), key=lambda i: spearmanr(modelled[i, seen], counted[seen])[0])
        scores.append(spearmanr(modelled[best, unseen], counted[unseen])[0])
    lower, median, upper = np.percentile(scores, [25, 50, 75])
    return {"median": round(float(median), 3), "lower": round(float(lower), 3), "upper": round(float(upper), 3)}


def _junction_traffic(city: City, edge_share: NDArray) -> NDArray[np.float64]:
    """Trips through the busiest node near each counted junction. A passing trip uses two edges."""
    through = np.bincount(city.net.edges.ravel(), np.repeat(edge_share, 2), len(city.net.node_xy)) / 2
    near = [_distance(city.net.node_xy, junction.xy[None]) < JUNCTION_RADIUS_M for junction in city.places.junctions]
    return np.array([through[nodes].max() for nodes in near])


def check_jams(city: City) -> Check:
    runs = _run(city, [(scenario, None, setting) for scenario in (NORMAL, STORM) for setting in SETTINGS])
    middles = city.net.node_xy[city.net.edges].mean(axis=1)
    main_roads = city.net.road_class <= MAIN_ROADS
    flooded_edges = np.concatenate([city.places.spots[r.spot_id].edges for r in city.places.storms[STORM].reports])

    def describe(lines: list[NDArray]) -> list[tuple[NDArray, int, bool]]:
        """Roads within 200 m, the largest road class among them, and whether any of them flooded."""
        near = [np.flatnonzero(_distance(middles, line) < JAM_RADIUS_M) for line in lines]
        return [
            (edges, int(city.net.road_class[edges].min()), bool(np.isin(edges, flooded_edges).any()))
            for edges in near
            if main_roads[edges].any()
        ]

    jams = describe([jam.line for jam in city.places.jams])
    controls = describe([node[None] for node in _control_junctions(city)])
    by_setting = {}
    for setting in SETTINGS:
        gain = runs[STORM, None, setting].edge_share - runs[NORMAL, None, setting].edge_share
        by_setting[setting.name] = {
            "allPlaces": _compare_gains(jams, controls, gain),
            "placesWithoutFloodedRoads": _compare_gains(
                [j for j in jams if not j[2]], [c for c in controls if not c[2]], gain
            ),
        }
    results = [result["allPlaces"] for result in by_setting.values()]
    aucs = [result["auc"] for result in results]
    return Check(
        id="jams",
        claim="Roads near reported jams gain more traffic than similar junctions elsewhere",
        method="Compare the largest gain within 200 m of 15 reported jams with other junctions on the same class of road",
        target="A score above 0.5 with p below 0.05 in all four settings, where 0.5 is chance",
        result=f"Score {min(aucs):.2f} to {max(aucs):.2f}",
        passed=all(r["auc"] > 0.5 and r["p"] < 0.05 for r in results),
        gate=False,
        details={"bySetting": by_setting, "jams": len(jams), "controls": len(controls)},
    )


def stratified_auc(jam_gain: ArrayLike, jam_class: ArrayLike, control_gain: ArrayLike, control_class: ArrayLike) -> float:
    """How often a jammed place gains more than a control on the same class of road. Ties count half."""
    jam_gain, control_gain = np.asarray(jam_gain, float), np.asarray(control_gain, float)
    same_class = np.asarray(jam_class)[:, None] == np.asarray(control_class)[None]
    difference = jam_gain[:, None] - control_gain[None]
    wins = (difference > 0) + 0.5 * (difference == 0)
    return float(wins[same_class].mean())


def _compare_gains(jams: list, controls: list, gain: NDArray) -> dict[str, float]:
    largest = np.array([gain[edges].max() for edges, _, _ in jams + controls])
    road_class = np.array([c for _, c, _ in jams + controls])
    is_jam = np.arange(len(largest)) < len(jams)

    def score(labels: NDArray) -> float:
        return stratified_auc(largest[labels], road_class[labels], largest[~labels], road_class[~labels])

    actual = score(is_jam)
    rng = np.random.default_rng(SEED)
    groups = [np.flatnonzero(road_class == c) for c in np.unique(road_class)]
    as_high = 0
    for _ in range(SHUFFLES):
        shuffled = is_jam.copy()
        for group in groups:
            shuffled[group] = rng.permutation(is_jam[group])
        as_high += score(shuffled) >= actual
    return {"auc": round(actual, 3), "p": round((1 + as_high) / (1 + SHUFFLES), 4), "places": len(jams)}


def _control_junctions(city: City) -> list[NDArray]:
    """Main-road junctions away from every reported jam, far enough apart to share no road."""
    main_edges = city.net.edges[city.net.road_class <= MAIN_ROADS]
    roads_meeting = np.bincount(main_edges.ravel(), minlength=len(city.net.node_xy))
    junctions = city.net.node_xy[(roads_meeting >= 3) & city.net.in_main_part]
    for jam in city.places.jams:
        junctions = junctions[_distance(junctions, jam.line) >= CONTROL_DISTANCE_M]
    chosen: list[NDArray] = []
    for junction in junctions:
        if not chosen or _distance(np.array(chosen), junction[None]).min() >= CONTROL_SPACING_M:
            chosen.append(junction)
    return chosen


def _run(city: City, cases: list[tuple[str, str | None, Setting]]) -> dict:
    """Runs each case with the seed and sample size of the stop rule."""
    jobs = [Job(*case, SEED, SAMPLES) for case in cases]
    results = run_many(jobs, homes_from(city, HOMES), city.net.residential_m, city.data_dir)
    return {case: results[job] for case, job in zip(cases, jobs)}


def _bridges(crossings: Sequence[Crossing]) -> list[Crossing]:
    return [c for c in crossings if c.kind == "bridge"]


def _with_known_names(crossings: list[Crossing], places: Places) -> list[Crossing]:
    """Gives the bridges named in the news their short ids."""
    renamed = list(crossings)
    for bridge in places.bridges.values():
        candidates = [i for i, c in enumerate(renamed) if c.kind == "bridge"]
        nearest = min(candidates, key=lambda i: np.hypot(*(to_xy(renamed[i].lat, renamed[i].lon) - bridge.xy)))
        renamed[nearest] = replace(renamed[nearest], id=bridge.id)
    return renamed


def _nearest_main_node(net: Network, place: NDArray) -> int:
    return int(np.where(net.in_main_part, _distance(net.node_xy, place[None]), np.inf).argmin())


def _distance(points: NDArray, line: NDArray) -> NDArray[np.float64]:
    """Metres from each point to a line. A line of one point is a place."""
    nearest = np.hypot(*(points - line[0]).T)
    for start, end in zip(line, line[1:]):
        along = end - start
        share = np.clip(((points - start) @ along) / (along @ along), 0, 1)
        nearest = np.minimum(nearest, np.hypot(*(points - start - share[:, None] * along).T))
    return nearest


def _largest(values: Mapping[str, float], count: int = 5) -> dict[str, float]:
    return {key: round(values[key], 3) for key in sorted(values, key=values.__getitem__, reverse=True)[:count]}

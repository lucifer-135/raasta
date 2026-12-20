"""Spreads trips over the road network and measures how long they take."""

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra

from raasta.network import CITY_CENTRE, ROAD_CLASSES, Network, to_xy

SLOWED_KMH = 5
LONGEST_TRIP_MINUTES = 180
CENTRE_PULL_RANGE_M = 2_000

HIGHWAY_CLASSES = ("motorway", "trunk")
HIGHWAY_EDGE_NORTH_M, HIGHWAY_EDGE_EAST_M = 8_400, 9_500
HIGHWAY_SPACING_M = 1_500


@dataclass(frozen=True)
class Setting:
    """One set of guesses about how people travel."""

    name: str
    route_noise: float  # how much travel times vary from trip to trip, which spreads the routes
    highway_share: float  # share of destinations at the edge of the city
    centre_pull: float  # how much more the city centre attracts trips
    decay_m: float  # larger values mean longer trips


SETTINGS = (
    Setting("best_fit", route_noise=0.4, highway_share=0, centre_pull=8, decay_m=3_000),
    Setting("highway_traffic", route_noise=0.8, highway_share=0.25, centre_pull=25, decay_m=3_000),
    Setting("more_spread", route_noise=0.8, highway_share=0, centre_pull=8, decay_m=3_000),
    Setting("simplest", route_noise=0, highway_share=0, centre_pull=0, decay_m=7_000),
)


@dataclass(frozen=True)
class RoadState:
    open: NDArray[np.bool_]
    minutes: NDArray[np.float64]


@dataclass(frozen=True)
class RunResult:
    edge_share: NDArray[np.float64]  # percent of all trips on each edge
    mean_minutes: float
    home_minutes: NDArray[np.float64]  # mean trip time by home node, 0 where nobody lives
    home_weight: NDArray[np.float64]  # share of trips that start at each node
    unreachable_share: float  # percent of trips with no route


def road_state(
    net: Network, closed_edges: Sequence[int], slowed_edges: Sequence[int], slow_kmh: float = SLOWED_KMH
) -> RoadState:
    is_open = np.ones(len(net.edges), bool)
    is_open[np.asarray(closed_edges, int)] = False
    minutes = net.minutes.copy()
    slowed = np.asarray(slowed_edges, int)
    minutes[slowed] = np.maximum(minutes[slowed], net.length_m[slowed] / (slow_kmh * 1000 / 60))
    return RoadState(is_open, minutes)


def simulate(
    net: Network,
    homes: NDArray,
    destinations: NDArray,
    state: RoadState,
    setting: Setting,
    seed: int,
    samples: int,
) -> RunResult:
    """Draws destinations, and sends trips to each one from every home.

    The random draws never depend on the road state. Two runs with the same seed therefore compare
    the same trips before and after a flood.
    """
    rng = np.random.default_rng(seed)
    homes = np.where(net.in_main_part, homes, 0)
    attraction = np.where(net.in_main_part, destinations, 0) * _centre_boost(net, setting)
    attraction = attraction / attraction.sum()
    entries = highway_entries(net)

    edge_share = np.zeros(len(net.edges))
    minutes_total, weight_total = np.zeros(len(net.node_xy)), np.zeros(len(net.node_xy))
    unreachable = 0.0
    for _ in range(samples):
        noise = np.exp(rng.normal(0, setting.route_noise, len(net.edges))) if setting.route_noise else 1
        from_highway = rng.random() < setting.highway_share and len(entries) > 0
        if from_highway:
            destination = int(rng.choice(entries))
            weight = attraction
        else:
            destination = int(rng.choice(len(attraction), p=attraction))
            distance = np.hypot(*(net.node_xy - net.node_xy[destination]).T)
            weight = homes * np.exp(-distance / setting.decay_m)
            weight = weight / weight.sum()

        minutes, towards = _shortest_paths(net, state, state.minutes * noise, destination)
        edge_share += _share_by_edge(net, weight, minutes, towards)
        unreachable += weight[~np.isfinite(minutes)].sum()
        minutes_total += weight * np.minimum(minutes, LONGEST_TRIP_MINUTES)
        weight_total += weight

    has_homes = weight_total > 0
    home_minutes = np.divide(minutes_total, weight_total, out=np.zeros_like(minutes_total), where=has_homes)
    return RunResult(
        edge_share=edge_share / samples * 100,
        mean_minutes=float(minutes_total.sum() / samples),
        home_minutes=home_minutes,
        home_weight=weight_total / samples,
        unreachable_share=float(unreachable / samples * 100),
    )


def highway_entries(net: Network) -> NDArray[np.int64]:
    """Places where highways leave the study box, at least 1.5 km apart."""
    on_highway = np.zeros(len(net.node_xy), bool)
    is_highway = np.isin(net.road_class, [ROAD_CLASSES.index(name) for name in HIGHWAY_CLASSES])
    on_highway[net.edges[is_highway].ravel()] = True
    east, north = np.abs(net.node_xy).T
    at_the_edge = (north > HIGHWAY_EDGE_NORTH_M) | (east > HIGHWAY_EDGE_EAST_M)
    chosen: list[int] = []
    for candidate in np.flatnonzero(on_highway & at_the_edge & net.in_main_part):
        gaps = np.hypot(*(net.node_xy[chosen] - net.node_xy[candidate]).T) if chosen else np.array([np.inf])
        if gaps.min() > HIGHWAY_SPACING_M:
            chosen.append(int(candidate))
    return np.array(chosen, dtype=np.int64)


def _centre_boost(net: Network, setting: Setting) -> NDArray[np.float64]:
    from_centre = np.hypot(*(net.node_xy - to_xy(*CITY_CENTRE)).T)
    return 1 + setting.centre_pull * np.exp(-from_centre / CENTRE_PULL_RANGE_M)


def _shortest_paths(
    net: Network, state: RoadState, minutes: NDArray, destination: int
) -> tuple[NDArray[np.float64], NDArray[np.int32]]:
    """Minutes from every node to the destination, and the next node on the way there."""
    size = len(net.node_xy)
    ends = net.edges[state.open].T
    roads = csr_matrix((minutes[state.open], ends), shape=(size, size))
    return dijkstra(roads, directed=False, indices=destination, return_predecessors=True)


def _share_by_edge(net: Network, weight: NDArray, minutes: NDArray, towards: NDArray) -> NDArray[np.float64]:
    """Adds up the trips on each edge, starting with the homes farthest from the destination."""
    reached = np.isfinite(minutes)
    passing = np.where(reached, weight, 0).tolist()
    next_node = towards.tolist()
    farthest_first = np.argsort(-np.where(reached, minutes, -1), kind="stable").tolist()
    for node in farthest_first:
        if next_node[node] >= 0:
            passing[next_node[node]] += passing[node]

    moving = np.flatnonzero(towards >= 0)
    share = np.zeros(len(net.edges))
    share[edge_numbers(net, moving, towards[moving])] = np.array(passing)[moving]
    return share


def edge_numbers(net: Network, first: NDArray, second: NDArray) -> NDArray[np.int64]:
    """The edge between each pair of neighbouring nodes."""
    size = len(net.node_xy)
    keys = net.edges[:, 0] * size + net.edges[:, 1]
    order = np.argsort(keys)
    wanted = np.minimum(first, second).astype(np.int64) * size + np.maximum(first, second)
    return order[np.searchsorted(keys, wanted, sorter=order)]

"""Runs many storms, repairs and settings at once."""

from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import NamedTuple

from numpy.typing import NDArray

from raasta.network import Network, load_network
from raasta.places import Places, load_places
from raasta.trips import SETTINGS, RoadState, RunResult, road_state, simulate

NORMAL, JUHI_ONLY = "normal", "juhi-only"
JUHI = "juhi-khalwa"
SETTING_BY_NAME = {setting.name: setting for setting in SETTINGS}


class Job(NamedTuple):
    scenario: str  # "normal", "juhi-only" or the date of a storm
    fixed: str | None  # the one spot that is repaired
    setting: str
    seed: int
    samples: int


def storm_state(net: Network, places: Places, scenario: str, fixed: str | None = None) -> RoadState:
    if scenario == NORMAL:
        return road_state(net, closed_edges=[], slowed_edges=[])
    if scenario == JUHI_ONLY:
        return road_state(net, closed_edges=places.spots[JUHI].edges, slowed_edges=[])

    reports = places.storms[scenario].reports
    if fixed is not None and fixed not in {report.spot_id for report in reports}:
        raise ValueError(f"Storm {scenario} did not flood '{fixed}', so it cannot be fixed there.")
    flooded = [report for report in reports if report.spot_id != fixed]
    return road_state(
        net,
        closed_edges=[e for r in flooded if r.closed for e in places.spots[r.spot_id].edges],
        slowed_edges=[e for r in flooded if not r.closed for e in places.spots[r.spot_id].edges],
    )


@dataclass(frozen=True)
class _City:
    net: Network
    places: Places
    homes: NDArray
    destinations: NDArray


_city: _City | None = None  # set once in each worker process


def run_many(
    jobs: list[Job], homes: NDArray, destinations: NDArray, data_dir: Path, workers: int = 6
) -> dict[Job, RunResult]:
    with ProcessPoolExecutor(workers, initializer=_load_city, initargs=(data_dir, homes, destinations)) as pool:
        return dict(zip(jobs, pool.map(_run, jobs)))


def _load_city(data_dir: Path, homes: NDArray, destinations: NDArray) -> None:
    global _city
    net = load_network(data_dir / "raw" / "roads.json")
    _city = _City(net, load_places(data_dir, net), homes, destinations)


def _run(job: Job) -> RunResult:
    assert _city is not None
    state = storm_state(_city.net, _city.places, job.scenario, job.fixed)
    setting = SETTING_BY_NAME[job.setting]
    return simulate(_city.net, _city.homes, _city.destinations, state, setting, job.seed, job.samples)

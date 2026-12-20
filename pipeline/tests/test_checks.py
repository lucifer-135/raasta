from types import SimpleNamespace

import numpy as np
import pytest
import rasterio
from rasterio.transform import from_origin

from raasta.checks import (
    bridge_check,
    carriageway_share,
    crossings_on_route,
    first_repair,
    first_repair_check,
    rank_bridges,
    stratified_auc,
)
from raasta.crossings import Crossing
from raasta.network import ROAD_CLASSES, to_lat_lon
from raasta.population import people_per_node
from raasta.trips import road_state
from square import edge, node

PRIMARY, TRUNK = ROAD_CLASSES.index("primary"), ROAD_CLASSES.index("trunk")
FOUR_SETTINGS = ("best_fit", "highway_traffic", "more_spread", "simplest")


def crossing(crossing_id, *edges, kind="bridge"):
    return Crossing(crossing_id, crossing_id, 26.45, 80.33, kind, edges)


def roads(*edges):
    return SimpleNamespace(edges=np.array(edges))


def test_joined_pieces_of_one_bridge_count_once():
    net = roads((0, 1), (1, 2))
    assert carriageway_share(net, np.array([10.0, 12.0]), crossing("flyover", 0, 1)) == 12


def test_separate_carriageways_are_added():
    net = roads((0, 1), (5, 6))
    assert carriageway_share(net, np.array([10.0, 12.0]), crossing("flyover", 0, 1)) == 22


def test_bridges_are_ranked_by_the_traffic_they_gain():
    net = roads((0, 1), (2, 3), (4, 5), (6, 7))
    crossings = [
        crossing("busy-but-steady", 0),
        crossing("gains-most", 1),
        crossing("loses", 2),
        crossing("level-crossing", 3, kind="ground"),
    ]
    normal, flooded = np.array([50.0, 1, 9, 0]), np.array([51.0, 8, 2, 40])
    assert rank_bridges(net, normal, flooded, crossings) == ["gains-most", "busy-but-steady", "loses"]


def rankings(changed=None):
    """Both named bridges in the top three everywhere, apart from one changed ranking."""
    usual = ["naya", "other", "govindnagar", "jhakarkati"]
    result = {(scenario, s): usual for scenario in ("juhi-only", "2025-09-08") for s in FOUR_SETTINGS}
    return result | (changed or {})


def test_bridge_gate_passes_when_every_setting_agrees():
    assert bridge_check(rankings(), nearest_three=["naya"], diversion=[]).passed


def test_bridge_gate_fails_if_one_setting_disagrees():
    changed = {("2025-09-08", "simplest"): ["naya", "other", "jhakarkati", "govindnagar"]}
    assert not bridge_check(rankings(changed), nearest_three=["naya"], diversion=[]).passed


def test_first_repair_is_the_lowest_remaining_delay():
    assert first_repair({"a": 30.2, "b": 29.9, "c": 30.0}) == "b"


def repair_minutes(**changed):
    usual = {"juhi-khalwa": 30.0, "gt-road-1": 31.0}
    return {setting: usual | changed.get(setting, {}) for setting in FOUR_SETTINGS}


def repair_check(minutes_by_fix):
    same = dict.fromkeys(FOUR_SETTINGS)
    length_km = {"juhi-khalwa": 0.1, "gt-road-1": 3.0}
    return first_repair_check(minutes_by_fix, normal={s: 26.0 for s in same}, flooded={s: 34.0 for s in same}, length_km=length_km)


def test_repair_gate_passes_and_reports_the_share_of_delay():
    check = repair_check(repair_minutes())
    assert check.passed
    assert check.details["bySetting"]["best_fit"]["shareOfDelay"] == pytest.approx(0.5)


def test_repair_gate_fails_if_one_setting_disagrees():
    assert not repair_check(repair_minutes(simplest={"gt-road-1": 29.0})).passed


def test_auc_compares_only_the_same_road_class():
    """The jammed primary road beats its control, and the trunk control is ignored."""
    assert stratified_auc([2.0], [PRIMARY], [1.0, 9.0], [PRIMARY, TRUNK]) == 1.0


def test_auc_of_equal_gains_is_one_half():
    assert stratified_auc([1.0, 1.0], [PRIMARY, PRIMARY], [1.0], [PRIMARY]) == 0.5


def test_route_lists_the_crossings_on_the_way(square_net):
    under, over = edge(square_net, "A", "B"), edge(square_net, "C", "D")
    crossings = [crossing("underpass", under, kind="tunnel"), crossing("flyover", over)]
    a, b = square_net.node_xy[[node(square_net, "A"), node(square_net, "B")]]
    closed = road_state(square_net, closed_edges=[under], slowed_edges=[])
    assert crossings_on_route(square_net, closed, crossings, a, b) == ["flyover"]


def test_every_populated_cell_reaches_a_main_part_node(square_net, tmp_path):
    lat, lon = to_lat_lon(-5500, 1500)
    people = np.array([[1.5, 2.25, -99999], [0, 4, 8]], dtype="float32")
    raster = tmp_path / "people.tif"
    with rasterio.open(
        raster, "w", driver="GTiff", height=2, width=3, count=1, dtype="float32", nodata=-99999, crs="EPSG:4326",
        transform=from_origin(lon, lat, 0.005, 0.005),
    ) as file:
        file.write(people, 1)
    homes = people_per_node(square_net, raster)
    assert homes.sum() == pytest.approx(15.75, abs=1e-6)
    assert (homes[~square_net.in_main_part] == 0).all()

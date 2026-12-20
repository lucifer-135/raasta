import json
from collections import Counter
from pathlib import Path

import pytest

from raasta.crossings import find_crossings
from raasta.network import load_network
from square import edge, track

RAW = Path(__file__).parents[2] / "data" / "raw"


def test_parallel_tracks_make_one_crossing(square_net):
    rail = {"elements": [track((-5200, 500), (-4800, 500)), track((-5200, 520), (-4800, 520))]}
    (crossing,) = find_crossings(square_net, rail)
    assert crossing.kind == "ground"
    assert crossing.name == "Underpass Road"
    assert crossing.edges == (edge(square_net, "A", "B"),)


def test_bridge_crossing_is_kept_apart(square_net):
    rail = {"elements": [track((-5200, 500), (-3800, 500))]}
    crossings = find_crossings(square_net, rail)
    assert {c.kind for c in crossings} == {"ground", "bridge"}


def test_track_that_misses_every_road_has_no_crossing(square_net):
    assert find_crossings(square_net, {"elements": [track((-4800, 500), (-4200, 500))]}) == []


@pytest.mark.data
def test_kanpur_has_86_crossings():
    rail = json.loads((RAW / "rail.json").read_text(encoding="utf-8"))
    crossings = find_crossings(load_network(RAW / "roads.json"), rail)
    assert Counter(c.kind for c in crossings) == {"ground": 62, "bridge": 19, "tunnel": 5}

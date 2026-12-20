import json

import numpy as np
import pytest

from raasta.places import load_places
from raasta.scenarios import Job, run_many, storm_state
from raasta.trips import SETTINGS
from square import edge, node, square_osm
from test_places import box, spot, write_places

STORM = "2025-09-08"
WHOLE_UNDERPASS = box(-5050, 400, -4950, 600)
WIDER_UNDERPASS = box(-5100, 300, -4900, 700)


@pytest.fixture
def folder(tmp_path):
    write_places(
        tmp_path,
        [spot("juhi-khalwa", WHOLE_UNDERPASS), spot("wider", WIDER_UNDERPASS)],
        reported=("juhi-khalwa", "wider"),
    )
    (tmp_path / "raw").mkdir()
    (tmp_path / "raw" / "roads.json").write_text(json.dumps(square_osm()), encoding="utf-8")
    return tmp_path


def test_normal_day_has_every_road_open(square_net, folder):
    state = storm_state(square_net, load_places(folder, square_net), "normal")
    assert state.open.all()


def test_juhi_only_closes_just_that_spot(square_net, folder):
    state = storm_state(square_net, load_places(folder, square_net), "juhi-only")
    assert np.flatnonzero(~state.open).tolist() == [edge(square_net, "A", "B")]


def test_fixing_a_spot_leaves_an_overlapping_spot_flooded(square_net, folder):
    state = storm_state(square_net, load_places(folder, square_net), STORM, fixed="juhi-khalwa")
    assert not state.open[edge(square_net, "A", "B")]


def test_fixing_a_spot_that_did_not_flood_is_rejected(square_net, folder):
    with pytest.raises(ValueError, match="dry-place"):
        storm_state(square_net, load_places(folder, square_net), STORM, fixed="dry-place")


def test_run_many_returns_a_result_for_every_job(square_net, folder):
    weights = np.zeros(len(square_net.node_xy))
    weights[[node(square_net, "A"), node(square_net, "B")]] = 1
    jobs = [Job(scenario, None, SETTINGS[0], seed=1, samples=4) for scenario in ("normal", STORM)]
    results = run_many(jobs, homes=weights, destinations=weights, data_dir=folder, workers=2)
    assert set(results) == set(jobs)
    assert results[jobs[1]].mean_minutes > results[jobs[0]].mean_minutes

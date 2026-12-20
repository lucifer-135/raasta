import numpy as np
import pytest

from raasta.trips import SETTINGS, Setting, road_state, simulate
from square import edge, node

SIMPLEST = next(s for s in SETTINGS if s.name == "simplest")
NOISY = next(s for s in SETTINGS if s.name == "more_spread")
MINUTES_PER_KM = 60 / 22  # trunk road


def weight_at(net, *names):
    weights = np.zeros(len(net.node_xy))
    weights[[node(net, name) for name in names]] = 1
    return weights


@pytest.fixture
def run(square_net):
    """Trips from a home at A to the only destination, B."""

    def run_with(closed=(), slowed=(), setting=SIMPLEST, homes=("A",), seed=1):
        state = road_state(
            square_net,
            closed_edges=[edge(square_net, *name) for name in closed],
            slowed_edges=[edge(square_net, *name) for name in slowed],
        )
        return simulate(
            square_net, weight_at(square_net, *homes), weight_at(square_net, "B"), state, setting, seed, samples=5
        )

    return run_with


def test_normal_trips_use_the_underpass(run, square_net):
    result = run()
    assert result.mean_minutes == pytest.approx(MINUTES_PER_KM, abs=0.01)
    assert result.edge_share[edge(square_net, "A", "B")] == pytest.approx(100)
    assert result.edge_share[edge(square_net, "C", "D")] == 0


def test_closing_the_underpass_moves_every_trip_to_the_bridge(run, square_net):
    result = run(closed=["AB"])
    assert result.edge_share[edge(square_net, "C", "D")] == pytest.approx(100)
    assert result.edge_share[edge(square_net, "A", "B")] == 0
    assert result.mean_minutes == pytest.approx(3 * MINUTES_PER_KM, abs=0.02)


def test_slowed_road_takes_12_minutes_per_km(run):
    assert run(closed=["CD"], slowed=["AB"]).mean_minutes == pytest.approx(12, abs=0.02)


def test_closed_wins_when_a_road_is_also_slowed(run):
    assert run(closed=["AB"], slowed=["AB"]).mean_minutes == pytest.approx(3 * MINUTES_PER_KM, abs=0.02)


def test_slowing_never_makes_a_slow_road_faster(square_net):
    slow_road = edge(square_net, "E", "F")  # residential, 8 km/h
    state = road_state(square_net, closed_edges=[], slowed_edges=[slow_road])
    assert state.minutes[slow_road] == pytest.approx(0.5 * 12, abs=0.02)
    crawling = road_state(square_net, [], [slow_road], slow_kmh=20)
    assert crawling.minutes[slow_road] == square_net.minutes[slow_road]


def test_cut_off_home_counts_as_180_minutes(run):
    result = run(closed=["AB", "CD"])
    assert result.mean_minutes == pytest.approx(180)
    assert result.unreachable_share == pytest.approx(100)
    assert np.isfinite(result.edge_share).all()
    assert np.isfinite(result.home_minutes).all()


def test_homes_off_the_main_network_are_ignored(run):
    assert run(homes=("A", "E")).mean_minutes == pytest.approx(MINUTES_PER_KM, abs=0.01)


def test_trips_join_up_along_the_way(run, square_net):
    """With the underpass closed, trips from A pass C on their way, so C-D carries both homes."""
    result = run(closed=["AB"], homes=("A", "C"))
    assert result.edge_share[edge(square_net, "C", "D")] == pytest.approx(100)
    assert 40 < result.edge_share[edge(square_net, "A", "C")] < 60


def test_every_state_sees_the_same_trips(run):
    """Road E-F carries no trips, so closing it must change nothing, even with random route choice."""
    normal, flooded = run(setting=NOISY), run(closed=["EF"], setting=NOISY)
    assert normal.mean_minutes == flooded.mean_minutes
    assert (normal.edge_share == flooded.edge_share).all()


def test_network_without_highway_entries_still_runs(run):
    only_highway = Setting("only_highway", route_noise=0, highway_share=1, centre_pull=0, decay_m=7000)
    assert run(setting=only_highway).mean_minutes == pytest.approx(MINUTES_PER_KM, abs=0.01)

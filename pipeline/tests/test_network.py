from pathlib import Path

import pytest

from raasta.network import ROAD_CLASSES, build_network, load_network, to_lat_lon, to_xy
from square import edge, node, osm_node, osm_way, square_osm

RAW = Path(__file__).parents[2] / "data" / "raw"


def one_road(east, north, highway):
    """A network with one 100 m road running north from the given place."""
    return build_network(
        {
            "elements": [
                osm_node(1, east, north),
                osm_node(2, east, north + 100),
                {"type": "way", "id": 9, "nodes": [1, 2], "tags": {"highway": highway}},
            ]
        }
    )


def speed_kmh(net, index=0):
    return net.length_m[index] / 1000 / (net.minutes[index] / 60)


def test_projection_round_trip():
    assert to_lat_lon(*to_xy(26.4522, 80.3326)) == pytest.approx((26.4522, 80.3326), abs=1e-9)


def test_length_and_surveyed_speed(square_net):
    underpass = edge(square_net, "A", "B")
    assert square_net.length_m[underpass] == pytest.approx(1000, abs=1)
    assert square_net.minutes[underpass] == pytest.approx(60 / 22, abs=0.01)


def test_central_roads_are_capped_at_9_kmh():
    east, north = to_xy(26.469, 80.347)
    assert speed_kmh(one_road(east, north, "trunk")) == pytest.approx(9, abs=0.01)


def test_slow_central_roads_keep_their_own_speed():
    east, north = to_xy(26.469, 80.347)
    assert speed_kmh(one_road(east, north, "living_street")) == pytest.approx(6, abs=0.01)


def test_link_road_uses_its_parent_class():
    net = one_road(-5000, 0, "trunk_link")
    assert ROAD_CLASSES[net.road_class[0]] == "trunk"


def test_only_the_bridge_is_a_bridge(square_net):
    assert square_net.is_bridge.sum() == 1
    assert square_net.is_bridge[edge(square_net, "C", "D")]


def test_separate_road_is_outside_the_main_part(square_net):
    assert not square_net.in_main_part[node(square_net, "E")]
    assert square_net.in_main_part[node(square_net, "A")]


def test_shared_edge_keeps_the_faster_road():
    osm = square_osm()
    osm["elements"].append(osm_way(106, "AB", highway="residential", name="Slow Lane"))
    net = build_network(osm)
    underpass = edge(net, "A", "B")
    assert net.minutes[underpass] == pytest.approx(60 / 22, abs=0.01)
    assert net.road_name[underpass] == "Underpass Road"


def test_each_end_gets_half_of_a_residential_road(square_net):
    assert square_net.residential_m[node(square_net, "E")] == pytest.approx(250, abs=1)
    assert square_net.residential_m[node(square_net, "A")] == 0


@pytest.mark.data
def test_kanpur_snapshot_size():
    net = load_network(RAW / "roads.json")
    assert (len(net.node_xy), len(net.edges)) == (140_913, 160_205)

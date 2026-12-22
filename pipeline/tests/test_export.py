import json

import numpy as np
import pytest
import rasterio

from raasta.checks import load_city
from raasta.export import TRIP_POINTS, _shape_points, bridge_agreed, export_all, make_layout, run_data
from raasta.trips import SETTINGS, road_state, simulate
from square import edge, node, square_osm, track, write_people
from test_buildings import corner_of, write_raster
from test_places import box, spot, write_places

ON_A_TRUNK_ROAD = box(-4600, -50, -4400, 50)


@pytest.fixture
def city(tmp_path):
    """The square, with a storm that closes the underpass and slows the road from A to C."""
    write_places(
        tmp_path,
        [spot("juhi-khalwa", box(-5050, 400, -4950, 600)), spot("a-to-c", ON_A_TRUNK_ROAD)],
        reported=("juhi-khalwa", "a-to-c"),
    )
    bridges = {"bridges": [{"id": "square", "name": "Square Flyover", "reportedAs": "Square bridge", "lat": 26.4645, "lon": 80.2797}]}
    (tmp_path / "bridges.json").write_text(json.dumps(bridges), encoding="utf-8")
    checks = [{"id": "bridges", "passed": False, "gate": True}, {"id": "jams", "passed": True, "gate": False}]
    (tmp_path / "checks.json").write_text(json.dumps(checks), encoding="utf-8")
    raw = tmp_path / "raw"
    raw.mkdir()
    roads = square_osm() | {"osm3s": {"timestamp_osm_base": "2026-12-20T18:31:21Z"}}
    yard = track((-6000, 520), (-5500, 520)) | {"tags": {"railway": "rail", "service": "yard"}}
    rail = {"elements": [track((-6000, 500), (-3000, 500)), yard]}
    # The wide river is mapped as an area of water too, and the narrow one is only a line.
    wide, narrow = (track((-8000, y), (-6000, y)) | {"tags": {"waterway": "river"}} for y in (3000, -3000))
    bank = track((-8100, 2800), (-5900, 2800), (-5900, 3200), (-8100, 3200), (-8100, 2800)) | {"tags": {"natural": "water"}}
    files = {"roads.json": roads, "rail.json": rail, "river.json": {"elements": [wide, narrow]}, "land.json": {"elements": [bank]}}
    for name, content in files.items():
        (raw / name).write_text(json.dumps(content), encoding="utf-8")
    write_people(raw / "ind_ppp_2020_constrained.tif", [[600]], west=-5000, north=100)
    house = np.zeros((2, 63, 63), "uint8")
    house[:, 28:35, 40:47] = [[[20]], [[90]]]
    write_raster(raw / "buildings.tif", house, corner_of(-5030, 530))
    return load_city(tmp_path)


@pytest.fixture
def exported(city, tmp_path):
    weights = np.zeros(len(city.net.node_xy))
    weights[[node(city.net, "A"), node(city.net, "B")]] = 1
    out = tmp_path / "web"
    export_all(city, weights, weights, out, samples=2, workers=2, trip_count=4)
    read = lambda name: json.loads((out / name).read_text(encoding="utf-8"))
    return read("city.json"), read("runs/2025-09-08.json"), read("runs/juhi-only.json"), read("checks.json")


def test_no_nan_or_infinity_for_a_cut_off_home(square_net):
    closed = road_state(square_net, [edge(square_net, "A", "B"), edge(square_net, "C", "D")], [])
    weights = np.zeros(len(square_net.node_xy))
    weights[[node(square_net, "A"), node(square_net, "B")]] = 1
    cut_off = simulate(square_net, weights, weights, closed, SETTINGS[3], seed=1, samples=3)
    data = run_data(make_layout(square_net), [cut_off], normal=[cut_off], trips=[])
    assert 0 < data["meanMinutes"] <= 180
    json.dumps(data, allow_nan=False)


def test_agreed_needs_all_four_settings():
    assert not bridge_agreed(gains=[1, 1, 1, 1], ranks=[1, 2, 3, 4])
    assert bridge_agreed(gains=[1, 1, 1, 1], ranks=[1, 2, 3, 3])
    assert not bridge_agreed(gains=[1, 1, -1, 1], ranks=[1, 1, 1, 1])


def test_every_run_has_one_flow_value_per_road(exported):
    city, storm, juhi_only, _ = exported
    for run in [storm["normal"], storm["storm"], *storm["fixes"].values(), juhi_only["storm"]]:
        assert len(run["flow"]) == len(city["roads"])
        assert len(run["delay"]) == city["grid"]["cols"] * city["grid"]["rows"]


def test_every_trip_has_32_points_in_every_run(exported):
    _, storm, _, _ = exported
    for run in [storm["normal"], storm["storm"], *storm["fixes"].values()]:
        assert len(run["trips"]) == 4
        assert {len(trip) for trip in run["trips"]} == {64}


def test_closing_the_underpass_moves_traffic_to_the_bridge(exported):
    city, _, juhi_only, _ = exported
    assert [b["id"] for b in juhi_only["bridges"]] == ["square"]
    assert juhi_only["bridges"][0]["gain"][0] > 0
    assert [b["id"] for b in city["bridges"] if b["reportedAs"]] == ["square"]


def test_a_reported_bridge_carries_the_name_the_news_used(exported):
    city, *_ = exported
    names = {bridge["id"]: bridge["reportedAs"] for bridge in city["bridges"]}
    assert names.pop("square") == "Square bridge"
    assert set(names.values()) <= {None}


def test_fixes_cover_every_spot_in_the_storm(exported):
    _, storm, _, _ = exported
    assert set(storm["fixes"]) == {"juhi-khalwa", "a-to-c"}
    assert {r["spotId"] for r in storm["repairs"]} == {"juhi-khalwa", "a-to-c"}


def test_juhi_only_has_no_fixes(exported):
    _, _, juhi_only, _ = exported
    assert juhi_only["stormId"] == "juhi-only"
    assert juhi_only["fixes"] == {} and juhi_only["repairs"] == []


def test_failed_bridge_check_carries_the_note(exported):
    *_, checks = exported
    notes = {check["id"]: check.get("afterResult") for check in checks}
    assert "kept the map" in notes["bridges"]
    assert notes["jams"] is None


def test_spots_carry_the_roads_they_flood(exported):
    city, *_ = exported
    lines = {spot["id"]: spot["lines"] for spot in city["spots"]}
    points = lambda line: {tuple(line[i : i + 2]) for i in range(0, len(line), 2)}
    assert [points(line) for line in lines["juhi-khalwa"]] == [{(-5000, 0), (-5000, 1000)}]
    assert [points(line) for line in lines["a-to-c"]] == [{(-5000, 0), (-4000, 0)}]


def test_map_shows_running_lines_but_not_yard_tracks(exported):
    city, *_ = exported
    assert city["rail"] == [[-6000, 500, -3000, 500]]


def test_a_river_mapped_as_water_is_not_drawn_again_as_a_line(exported):
    assert exported[0]["river"] == [[-8000, -3000, -6000, -3000]]


def test_a_drawn_trip_keeps_to_its_road():
    # A long way east with a short step south, which evenly spaced points would cut across.
    route = np.array([[100 * i, 0] for i in range(31)] + [[3000, -100]] + [[3100 + 100 * i, -100] for i in range(30)])
    drawn = _shape_points(route)
    assert len(drawn) == TRIP_POINTS
    assert {(0, 0), (3000, 0), (3000, -100), (6000, -100)} <= {tuple(point) for point in drawn}


def test_a_short_trip_still_has_every_point():
    drawn = _shape_points(np.array([[0, 0], [100, 0]]))
    assert len(drawn) == TRIP_POINTS
    assert (np.diff(drawn[:, 0]) > 0).all()
    assert (_shape_points(np.array([[5, 7]])) == [5, 7]).all()


def test_the_city_carries_a_light_for_every_100_people(exported):
    city = exported[0]
    assert city["homes"]["peoplePerLight"] == 100
    assert len(city["homes"]["at"]) == 6 * 2
    assert all(isinstance(metres, int) for metres in city["homes"]["at"])


def test_the_map_gets_its_buildings_and_the_place_of_its_ground_picture(exported, tmp_path):
    ground = exported[0]["ground"]
    raw = (tmp_path / "web/buildings.bin").read_bytes()
    blocks = np.frombuffer(raw, dtype=[("at", "<i2", 2), ("side", "u1"), ("height", "u1"), ("turn", "u1"), ("free", "u1")])
    assert len(blocks) > 0
    assert blocks["at"] == pytest.approx(np.full((len(blocks), 2), [-4856, 404]), abs=14)
    assert set(blocks["height"]) == {20}
    with rasterio.open(tmp_path / "web/ground.png") as picture:
        assert (picture.width, picture.height) == (ground["cols"], ground["rows"])
        east, north = (int((metres - ground[side]) / ground["cellM"]) for metres, side in ((-4950, "west"), (50, "south")))
        assert picture.read(3)[ground["rows"] - 1 - north, east] > 0  # the 600 people of the raster live here

import json
from pathlib import Path

import pytest

from raasta.crossings import find_crossings
from raasta.network import load_network, to_lat_lon
from raasta.places import SpotReport, load_places
from square import edge

DATA = Path(__file__).parents[2] / "data"


def report(barricaded=False, depth_cm=None):
    return SpotReport("a-spot", barricaded, depth_cm, "seen", "https://example.org/report")


def box(west, south, east, north):
    corners = [(west, south), (east, south), (east, north), (west, north), (west, south)]
    ring = [[lon, lat] for lat, lon in (to_lat_lon(*corner) for corner in corners)]
    return {"type": "Polygon", "coordinates": [ring]}


def spot(spot_id, geometry):
    names = {"nameEn": spot_id, "nameHi": spot_id, "aliases": [], "confidence": "exact"}
    return {"type": "Feature", "properties": {"id": spot_id, **names}, "geometry": geometry}


OVER_THE_UNDERPASS = box(-5050, 400, -4950, 600)
OVER_THE_BRIDGE = box(-4050, 400, -3950, 600)
EMPTY_FIELD = box(-4600, 400, -4500, 600)


def write_places(folder, spots, reported=("underpass",), source="https://example.org/report"):
    """Writes the smallest complete set of input files."""
    reports = [{"spotId": s, "barricaded": True, "depthCm": None, "evidence": "Barriers"} for s in reported]
    storm = {"id": "2025-09-08", "title": "8 September 2025", "sourceUrl": source, "reports": reports}
    files = {
        "spots.geojson": {"type": "FeatureCollection", "features": spots},
        "storms.json": {"storms": [storm]},
        "bridges.json": {"bridges": []},
        "junction_counts.json": {"junctions": []},
        "jams_2025_09_08.json": {"places": []},
    }
    for name, content in files.items():
        (folder / name).write_text(json.dumps(content), encoding="utf-8")
    return folder


def test_barricade_closes_the_road():
    assert report(barricaded=True).closed


@pytest.mark.parametrize(("depth_cm", "closed"), [(29, False), (30, True), (120, True), (None, False)])
def test_water_of_30_cm_or_more_closes_the_road(depth_cm, closed):
    assert report(depth_cm=depth_cm).closed is closed


def test_spot_holds_the_roads_inside_its_outline(square_net, tmp_path):
    places = load_places(write_places(tmp_path, [spot("underpass", OVER_THE_UNDERPASS)]), square_net)
    assert places.spots["underpass"].edges.tolist() == [edge(square_net, "A", "B")]
    assert places.storms["2025-09-08"].reports[0].closed


def test_outline_without_a_road_is_rejected(square_net, tmp_path):
    folder = write_places(tmp_path, [spot("underpass", OVER_THE_UNDERPASS), spot("empty-field", EMPTY_FIELD)])
    with pytest.raises(ValueError, match="empty-field"):
        load_places(folder, square_net)


def test_bridges_stay_open(square_net, tmp_path):
    folder = write_places(tmp_path, [spot("flyover", OVER_THE_BRIDGE)], reported=("flyover",))
    with pytest.raises(ValueError, match="flyover"):
        load_places(folder, square_net)


def test_unknown_spot_in_a_storm_is_rejected(square_net, tmp_path):
    folder = write_places(tmp_path, [spot("underpass", OVER_THE_UNDERPASS)], reported=("atlantis",))
    with pytest.raises(ValueError, match="2025-09-08.*atlantis"):
        load_places(folder, square_net)


def test_source_must_be_https(square_net, tmp_path):
    folder = write_places(tmp_path, [spot("underpass", OVER_THE_UNDERPASS)], source="http://example.org")
    with pytest.raises(ValueError, match="https"):
        load_places(folder, square_net)


@pytest.mark.data
def test_kanpur_places_load():
    places = load_places(DATA, load_network(DATA / "raw" / "roads.json"))
    reports = {storm_id: {r.spot_id: r for r in storm.reports} for storm_id, storm in places.storms.items()}
    assert {storm_id: len(r) for storm_id, r in reports.items()} == {
        "2025-06-19": 7,
        "2025-06-29": 13,
        "2025-07-05": 15,
        "2025-08-04": 15,
        "2025-09-08": 23,
    }
    closed_by_juhi = [storm_id for storm_id, r in reports.items() if "juhi-khalwa" in r]
    assert closed_by_juhi == ["2025-06-19", "2025-06-29", "2025-07-05", "2025-09-08"]
    assert all(reports[storm_id]["juhi-khalwa"].closed for storm_id in closed_by_juhi)
    assert len(places.junctions) == 15
    assert len(places.jams) == 15
    assert set(places.bridges) == {"naya", "govindnagar", "jhakarkati"}


@pytest.mark.data
def test_juhi_outline_holds_the_road_under_the_railway():
    net = load_network(DATA / "raw" / "roads.json")
    rail = json.loads((DATA / "raw" / "rail.json").read_text(encoding="utf-8"))
    under_the_railway = next(c for c in find_crossings(net, rail) if c.id == "26.4522_80.3326")
    assert set(under_the_railway.edges) <= set(load_places(DATA, net).spots["juhi-khalwa"].edges.tolist())

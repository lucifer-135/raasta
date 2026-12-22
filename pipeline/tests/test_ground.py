import json

import numpy as np
import pytest
import rasterio

from raasta.ground import SHORE_M, GroundShape, ground_bands, write_ground
from raasta.network import to_lat_lon

SHAPE = GroundShape(west=0, south=0, cell_m=20, cols=50, rows=40)


def place(east, north):
    lat, lon = to_lat_lon(east, north)
    return {"lat": lat, "lon": lon}


def ring(*corners):
    return [place(*corner) for corner in (*corners, corners[0])]


def box(west, south, east, north):
    return ring((west, south), (east, south), (east, north), (west, north))


def bands(tmp_path, *elements, homes=np.empty((0, 2))):
    (tmp_path / "land.json").write_text(json.dumps({"elements": list(elements)}), encoding="utf-8")
    return ground_bands(tmp_path / "land.json", homes, SHAPE)


def test_the_value_is_the_distance_to_the_shore(tmp_path):
    lake = {"type": "way", "tags": {"natural": "water"}, "geometry": box(200, 200, 600, 600)}
    water, park, _ = bands(tmp_path, lake)
    assert water[20, 20] == pytest.approx(SHORE_M + 190, abs=15)  # the middle, 190 m from the nearest side
    assert water[20, 9] == pytest.approx(SHORE_M - 10, abs=11)  # just outside
    assert water[2, 2] == 0
    assert not park.any()


def test_a_slanting_shore_is_smooth(tmp_path):
    # Measured from whole cells, this shore came out as a row of steps, which the map drew as scallops.
    lake = {"type": "way", "tags": {"natural": "water"}, "geometry": ring((0, 100), (1000, 400), (1000, 800), (0, 800))}
    water, *_ = bands(tmp_path, lake)
    east = np.arange(5, 45)
    for row in (12, 14):
        above = (row + 0.5) * 20 - (100 + 0.3 * (east + 0.5) * 20)
        near = np.abs(above) < 45
        expected = SHORE_M + above / np.hypot(1, 0.3)
        assert near.sum() > 10
        assert np.abs(water[row, east] - expected)[near].max() < 3


def test_a_river_made_of_several_pieces_keeps_its_island(tmp_path):
    bank = box(100, 100, 900, 700)
    # The second piece is drawn the other way round, as OpenStreetMap allows.
    outer = [{"type": "way", "role": "outer", "geometry": piece} for piece in (bank[:3], bank[2:][::-1])]
    island = {"type": "way", "role": "inner", "geometry": box(400, 300, 600, 500)}
    river = {"type": "relation", "tags": {"natural": "water"}, "members": [*outer, island]}
    water, *_ = bands(tmp_path, river)
    assert water[20, 10] > SHORE_M  # in the water
    assert water[20, 25] < SHORE_M  # on the island


def test_parks_and_woods_are_kept_apart_from_water(tmp_path):
    park = {"type": "way", "tags": {"leisure": "park"}, "geometry": box(200, 200, 600, 600)}
    water, green, _ = bands(tmp_path, park)
    assert green[20, 20] > SHORE_M
    assert not water.any()


def test_the_ground_is_brightest_where_most_people_live(tmp_path):
    homes = np.array([[510.0, 410.0]] * 30 + [[110.0, 110.0]] * 5)
    *_, lamps = bands(tmp_path, homes=homes)
    assert lamps[20, 25] == lamps.max() == 255
    assert 0 < lamps[5, 5] < 255
    assert lamps[38, 2] == 0


def test_the_first_row_of_the_picture_is_the_north(tmp_path):
    lake = {"type": "way", "tags": {"natural": "water"}, "geometry": box(0, 600, 1000, 800)}
    write_ground(tmp_path / "ground.png", bands(tmp_path, lake))
    with rasterio.open(tmp_path / "ground.png") as file:
        assert (file.count, file.width, file.height) == (3, SHAPE.cols, SHAPE.rows)
        picture = file.read(1)
    assert picture[4, 25] > SHORE_M > picture[35, 25]

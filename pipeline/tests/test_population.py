import numpy as np
import pytest

from raasta.network import to_lat_lon
from raasta.population import beside_roads, home_lights
from square import write_people

# Three cells of 100 m side by side, their south-west corner on the city origin.
PEOPLE = [[1000, 0, 250]]


@pytest.fixture
def raster(tmp_path):
    path = tmp_path / "people.tif"
    write_people(path, PEOPLE, west=0, north=100)
    return path


def test_one_light_stands_for_the_same_number_of_people_everywhere(raster):
    east = home_lights(raster, people_per_light=50)[:, 0]
    assert len(east) == 25
    assert (east < 100).sum() == 20
    assert (east > 200).sum() == 5


def test_lights_stay_inside_the_cell_their_people_live_in(raster):
    east, north = home_lights(raster, people_per_light=50).T
    assert not ((east > 100) & (east < 200)).any()
    assert north.min() > 0 and north.max() < 100
    assert len(np.unique(north)) == len(north)


def test_lights_are_the_same_in_every_export(raster):
    assert np.array_equal(home_lights(raster, 50), home_lights(raster, 50))


def test_a_light_moves_to_the_side_of_the_nearest_road_it_was_already_on(square_net):
    # A-B runs north along x = -5000.
    homes = np.array([[-5060.0, 400.0], [-4970.0, 700.0]])
    assert beside_roads(homes, square_net) == pytest.approx(np.array([[-5010, 400], [-4990, 700]]), abs=3)


def test_a_light_with_no_mapped_road_nearby_stays_where_it_is(square_net):
    far = np.array([[-4500.0, 500.0]])
    assert np.array_equal(beside_roads(far, square_net), far)

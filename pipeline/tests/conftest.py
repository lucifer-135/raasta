import pytest

from raasta.network import build_network
from square import square_osm


@pytest.fixture
def square_net():
    return build_network(square_osm())

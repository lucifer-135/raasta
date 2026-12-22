import numpy as np
import pytest
import rasterio
from rasterio.transform import from_origin
from rasterio.warp import transform

from raasta.buildings import BLOCK_CELL_M, HEIGHT_STEP_M, building_blocks, fetch_buildings, write_blocks
from raasta.network import to_lat_lon

UTM = "EPSG:32644"


def corner_of(east, north):
    lat, lon = to_lat_lon(east, north)
    (x,), (y,) = transform("EPSG:4326", UTM, [lon], [lat])
    return x, y


def write_raster(path, bands, corner, pixel_m=4, **more):
    shape = {"width": bands.shape[2], "height": bands.shape[1], "count": len(bands), "dtype": bands.dtype.name} | more
    with rasterio.open(path, "w", driver="GTiff", crs=UTM, transform=from_origin(*corner, pixel_m, pixel_m), **shape) as file:
        file.write(bands)
    return path


@pytest.fixture
def heights(tmp_path):
    """A saved raster around the middle of the square's Underpass Road. A building is (rows, columns, metres)."""

    def make(*buildings, sure=90):
        bands = np.zeros((2, 63, 63), "uint8")
        for rows, columns, metres in buildings:
            bands[0, rows, columns], bands[1, rows, columns] = metres / HEIGHT_STEP_M, sure
        return write_raster(tmp_path / "buildings.tif", bands, corner_of(-5030, 530))

    return make


def test_only_the_study_area_is_saved_and_parts_meet_without_a_gap(tmp_path):
    x, y = (4 * round(at / 4) for at in corner_of(-200, 200))
    bands = np.stack([np.zeros((50, 50)), np.full((50, 50), 7.5), np.full((50, 50), 0.8)]).astype("float32")
    west = write_raster(tmp_path / "west.tif", bands, (x, y), nodata=-99)
    east = write_raster(tmp_path / "east.tif", bands, (x + 200, y), nodata=-99)
    fetch_buildings(tmp_path / "buildings.tif", [str(west), str(east)])
    with rasterio.open(tmp_path / "buildings.tif") as file:
        height, sure = file.read()
        row, column = file.index(x + 2, y - 2)
    assert height[row : row + 50, column : column + 100].tolist() == [[15] * 100] * 50
    assert (sure == 80).sum() == (height == 15).sum() == 5000


def test_a_block_has_the_size_and_average_height_of_its_buildings(heights, square_net):
    found = building_blocks(heights((slice(28, 32), slice(28, 32), 12), (slice(32, 34), slice(28, 32), 6)), square_net)
    assert found.height_m == pytest.approx([10], abs=0.6)
    assert found.side_m == pytest.approx([np.sqrt(6 * 4 * 16)], abs=0.5)


def test_specks_doubtful_shapes_and_low_walls_give_no_block(heights, square_net):
    assert len(building_blocks(heights((slice(30, 31), slice(30, 31), 9)), square_net).xy) == 0
    assert len(building_blocks(heights((slice(28, 35), slice(28, 35), 9), sure=30), square_net).xy) == 0
    assert len(building_blocks(heights((slice(28, 35), slice(28, 35), 1)), square_net).xy) == 0


def test_no_block_stands_on_a_road(heights, square_net):
    # The road runs 30 m east of the raster's west side, so these buildings lie across it.
    found = building_blocks(heights((slice(0, 63), slice(5, 10), 8)), square_net)
    assert len(found.xy) > 3
    assert np.all(np.abs(found.xy[:, 0] - -5000) >= found.side_m / 2)


def test_blocks_turn_with_the_nearest_road(heights, square_net):
    found = building_blocks(heights((slice(28, 34), slice(14, 20), 8)), square_net)
    assert found.turn == pytest.approx([0], abs=0.01)  # the road runs due north


def test_the_file_holds_eight_bytes_for_each_block(heights, square_net, tmp_path):
    found = building_blocks(heights((slice(28, 34), slice(28, 34), 12.4)), square_net)
    write_blocks(tmp_path / "buildings.bin", found)
    raw = (tmp_path / "buildings.bin").read_bytes()
    assert len(raw) == 8 * len(found.xy)
    assert np.frombuffer(raw[:4], "<i2") == pytest.approx(found.xy[0], abs=0.5)
    assert raw[5] * HEIGHT_STEP_M == pytest.approx(found.height_m[0], abs=HEIGHT_STEP_M)
    assert raw[4] == pytest.approx(found.side_m[0], abs=0.5) and raw[4] <= BLOCK_CELL_M

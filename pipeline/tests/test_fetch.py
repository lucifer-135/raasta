import io
import urllib.error

import pytest

from raasta.fetch import fetch_overpass


class FakeServer:
    """Fails with the given status codes, then answers."""

    def __init__(self, *failures):
        self.failures = list(failures)
        self.waits = []

    def open(self, request, timeout):
        if self.failures:
            raise urllib.error.HTTPError(request.full_url, self.failures.pop(0), "busy", {}, io.BytesIO())
        return io.BytesIO(b'{"elements": []}')


def test_busy_server_is_retried_with_longer_waits():
    server = FakeServer(429, 504, 502)
    assert fetch_overpass("query", open_url=server.open, wait=server.waits.append) == {"elements": []}
    assert len(server.waits) == 3
    assert server.waits == sorted(set(server.waits))


def test_bad_query_is_not_retried():
    server = FakeServer(400)
    with pytest.raises(urllib.error.HTTPError):
        fetch_overpass("query", open_url=server.open, wait=server.waits.append)
    assert server.waits == []


def test_server_that_stays_busy_raises():
    server = FakeServer(*[504] * 20)
    with pytest.raises(RuntimeError, match="Overpass"):
        fetch_overpass("query", open_url=server.open, wait=server.waits.append)

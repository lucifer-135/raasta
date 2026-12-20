"""Commands: python -m raasta fetch"""

import argparse
from pathlib import Path

from raasta.fetch import fetch_all

DATA_DIR = Path(__file__).parents[2] / "data"


def main() -> None:
    parser = argparse.ArgumentParser(prog="raasta", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("fetch", help="download roads, railways and rivers from OpenStreetMap")
    options = parser.parse_args()
    if options.command == "fetch":
        fetch_all(DATA_DIR / "raw")


if __name__ == "__main__":
    main()

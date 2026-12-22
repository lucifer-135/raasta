"""Commands: python -m raasta fetch, check and export"""

import argparse
import sys
from pathlib import Path

from raasta.checks import HOMES, homes_from, load_city, run_checks
from raasta.export import export_all
from raasta.fetch import fetch_all

DATA_DIR = Path(__file__).parents[2] / "data"
WEB_DATA_DIR = Path(__file__).parents[2] / "web" / "public" / "data"


def main() -> None:
    parser = argparse.ArgumentParser(prog="raasta", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("fetch", help="download the map from OpenStreetMap and building heights from Google")
    check = commands.add_parser("check", help="test the model, and fail if the stop rule fails")
    check.add_argument("--only", choices=("junctions", "bridges", "first_repair", "jams"))
    commands.add_parser("export", help="write the files the browser shows")
    options = parser.parse_args()
    if options.command == "fetch":
        fetch_all(DATA_DIR / "raw")
    elif options.command == "check":
        checks = run_checks(DATA_DIR, options.only)
        for result in checks:
            print(f"{'PASS' if result.passed else 'FAIL'}  {result.id}{' (stop rule)' if result.gate else ''}: {result.result}")
        if any(result.gate and not result.passed for result in checks):
            sys.exit(1)
    elif options.command == "export":
        city = load_city(DATA_DIR)
        export_all(city, homes_from(city, HOMES), city.net.residential_m, WEB_DATA_DIR)


if __name__ == "__main__":
    main()

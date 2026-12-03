import argparse
import json
from pathlib import Path

from app.config import Settings
from app.main import create_app

if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Export the AnchorKB OpenAPI contract."
    )
    parser.add_argument(
        "--check", action="store_true", help="Check the saved contract."
    )
    args = parser.parse_args()
    settings = Settings(
        _env_file=None,
        api_environment="development",
        db_host="127.0.0.1",
        db_port=5432,
        db_name="anchorkb",
        db_runtime_user="anchorkb_runtime",
        db_runtime_password="openapi-export-only",
    )
    contract = Path(__file__).resolve().parents[1] / "docs" / "openapi.json"
    content = json.dumps(create_app(settings).openapi(), indent=2) + "\n"
    if args.check:
        if contract.read_text(encoding="utf-8") != content:
            parser.exit(
                1,
                "OpenAPI contract has drifted. Run export_openapi.py to refresh it.\n",
            )
        print("OpenAPI contract matches the saved snapshot.")
    else:
        contract.write_text(content, encoding="utf-8", newline="\n")

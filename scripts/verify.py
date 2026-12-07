"""Run the same regression checks locally and in hosted CI."""

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def run(directory: Path, *command: str) -> None:
    print(f"[{directory.name}] {' '.join(command)}", flush=True)
    subprocess.run(command, cwd=directory, check=True)


def npm_command() -> tuple[str, ...]:
    if os.name != "nt":
        return ("npm",)
    # The Windows npm shim may delegate to an older user-scoped npm installation.
    node = Path(
        subprocess.check_output(["node", "-p", "process.execPath"], text=True).strip()
    )
    return (str(node), str(node.parent / "node_modules" / "npm" / "bin" / "npm-cli.js"))


def main() -> None:
    backend = ROOT / "backend"
    run(ROOT, sys.executable, "-m", "pip", "check")
    run(ROOT, sys.executable, "-m", "ruff", "check", "backend", "scripts/verify.py")
    run(
        ROOT,
        sys.executable,
        "-m",
        "ruff",
        "format",
        "--check",
        "backend",
        "scripts/verify.py",
    )
    run(backend, sys.executable, "export_openapi.py", "--check")
    run(backend, sys.executable, "-m", "pytest", "-q", "-ra", "--tb=short")

    frontend = ROOT / "frontend"
    npm = npm_command()
    run(frontend, *npm, "--version")
    run(frontend, *npm, "ci", "--ignore-scripts", "--no-audit", "--no-fund")
    for task in ("api:check", "lint", "typecheck", "test", "build"):
        run(frontend, *npm, "run", task)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)

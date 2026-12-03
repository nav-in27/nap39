#!/usr/bin/env python3
"""Unified launcher for nap39 (AI Study Manager).

Usage:
    python start_project.py              # Start Next.js dev server and open app
    python start_project.py --prod       # Build and run production server
    python start_project.py --check      # Run TypeScript, unit tests, and ESLint
    python start_project.py --port 3001  # Use a custom port
    python start_project.py --no-browser # Start without opening the browser
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 3000


def resolve_executable(name: str) -> str:
    """Resolve a CLI executable across Windows (.cmd) and POSIX platforms."""
    candidates = [f"{name}.cmd", name] if platform.system() == "Windows" else [name]
    for candidate in candidates:
        resolved = shutil.which(candidate)
        if resolved:
            return resolved
    raise SystemExit(
        f"[error] Required tool '{name}' was not found on PATH. Install Node.js 20+ and npm first."
    )


def parse_env_keys(env_path: Path) -> set[str]:
    """Return configured variable names from an env file without exposing values."""
    keys: set[str] = set()
    if not env_path.exists():
        return keys

    for raw_line in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        if key.strip() and value.strip():
            keys.add(key.strip())
    return keys


def check_environment(root: Path) -> None:
    """Print non-sensitive environment readiness hints before starting."""
    env_local = root / ".env.local"
    env_fallback = root / ".env"

    if not env_local.exists() and not env_fallback.exists():
        print(
            "[warn] Neither .env.local nor .env was found. Copy .env.example to .env.local and fill in Supabase/LLM keys."
        )
        return

    configured = parse_env_keys(env_local if env_local.exists() else env_fallback)
    has_supabase_url = bool(
        {"NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"} & configured
    )
    has_supabase_pub = bool(
        {
            "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
            "NEXT_PUBLIC_SUPABASE_ANON_KEY",
            "SUPABASE_PUBLISHABLE_KEY",
        }
        & configured
    )
    if not (has_supabase_url and has_supabase_pub):
        print(
            "[warn] Supabase URL or publishable key looks empty in .env.local; auth routes will show setup guidance."
        )

    has_llm = bool(
        {"GROQ_API_KEY", "GEMINI_API_KEY", "OPENROUTER_API_KEY"} & configured
    )
    if not has_llm:
        print(
            "[warn] No LLM API keys (GROQ_API_KEY / GEMINI_API_KEY / OPENROUTER_API_KEY) detected in .env.local."
        )


def ensure_dependencies(root: Path, npm_exe: str, force_install: bool) -> None:
    """Install npm dependencies if node_modules is absent or --install is set."""
    node_modules = root / "node_modules"
    if node_modules.exists() and not force_install:
        return

    print("[setup] Installing npm dependencies...")
    subprocess.run([npm_exe, "install"], cwd=root, check=True)


_LOCAL_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def fetch_json(url: str, timeout: float = 2.0) -> tuple[int, dict[str, Any] | None]:
    """Perform a lightweight local GET request (bypassing OS HTTP proxies) and parse JSON."""
    try:
        with _LOCAL_OPENER.open(url, timeout=timeout) as response:
            status = getattr(response, "status", 200)
            body = response.read().decode("utf-8", errors="ignore")
            return status, json.loads(body) if body else None
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", errors="ignore")
        try:
            payload = json.loads(body) if body else None
        except json.JSONDecodeError:
            payload = None
        return err.code, payload
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError):
        return 0, None


def is_port_in_use(host: str, port: int) -> bool:
    """Check whether a TCP listener is already bound on host:port."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.5)
        return sock.connect_ex((host, port)) == 0


def check_existing_nap39_server(host: str, port: int) -> bool:
    """Return True if an active nap39 server already responds cleanly on this port."""
    hosts_to_check = list(dict.fromkeys([host, "localhost", "127.0.0.1"]))
    for candidate_host in hosts_to_check:
        status, payload = fetch_json(
            f"http://{candidate_host}:{port}/api/health", timeout=5.0
        )
        if status == 200 and isinstance(payload, dict) and payload.get("ok") is True:
            return True
    return False


def report_keepalive_status(host: str, port: int) -> None:
    """Query /api/keepalive once the server is up and log Supabase status."""
    status, payload = fetch_json(f"http://{host}:{port}/api/keepalive", timeout=10.0)
    if status == 200 and isinstance(payload, dict) and payload.get("ok"):
        print("[ready] Supabase connection verified (database: reachable).")
    elif isinstance(payload, dict) and payload.get("error"):
        print(f"[warn] Supabase check returned HTTP {status}: {payload['error']}")
    else:
        print(f"[warn] Keepalive check returned HTTP {status}.")


def terminate_process_tree(proc: subprocess.Popen[Any]) -> None:
    """Stop the spawned server and any child processes cleanly across platforms."""
    if proc.poll() is not None:
        return

    if platform.system() == "Windows":
        subprocess.run(
            ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
    else:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
            proc.wait(timeout=5)
        except (ProcessLookupError, subprocess.TimeoutExpired):
            proc.kill()


def wait_and_open_browser(
    proc: subprocess.Popen[Any],
    host: str,
    port: int,
    open_browser: bool,
    timeout_sec: float = 90.0,
) -> None:
    """Poll /api/health until ready, verify Supabase keepalive, and open the browser."""
    deadline = time.monotonic() + timeout_sec
    browser_url = f"http://localhost:{port}"

    while time.monotonic() < deadline:
        if proc.poll() is not None:
            return
        if check_existing_nap39_server(host, port):
            print(f"\n[ready] nap39 is running at {browser_url}")
            report_keepalive_status(host, port)
            if open_browser:
                webbrowser.open(browser_url)
            print("[info] Press Ctrl+C to stop the server.\n")
            return
        time.sleep(0.5)

    print(
        f"[warn] Server did not pass /api/health within {int(timeout_sec)}s; check console logs above."
    )


def run_preflight_checks(root: Path, npm_exe: str, npx_exe: str) -> int:
    """Execute TypeScript check, unit tests, ESLint, and production perf budget checks."""
    commands = [
        ("TypeScript check", [npx_exe, "tsc", "--noEmit"]),
        ("Unit test suite", [npm_exe, "test"]),
        ("ESLint", [npm_exe, "run", "lint"]),
        ("Production build & perf budget check", [npm_exe, "run", "build"]),
    ]
    for label, cmd in commands:
        print(f"\n[check] Running {label}...")
        result = subprocess.run(cmd, cwd=root)
        if result.returncode != 0:
            print(f"[error] {label} failed with exit code {result.returncode}.")
            return result.returncode

    print("\n[ok] All checks passed.")
    return 0


def parse_args() -> argparse.Namespace:
    """Parse command-line options for the launcher."""
    parser = argparse.ArgumentParser(
        description="Start nap39 (AI Personal Study Companion)."
    )
    parser.add_argument(
        "--host",
        default=DEFAULT_HOST,
        help=f"Host interface to bind (default: {DEFAULT_HOST}).",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_PORT,
        help=f"Port to listen on (default: {DEFAULT_PORT}).",
    )
    parser.add_argument(
        "--prod",
        action="store_true",
        help="Build the Next.js production bundle and run `npm run start`.",
    )
    parser.add_argument(
        "--install",
        action="store_true",
        help="Force `npm install` even if node_modules already exists.",
    )
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Do not open the application URL automatically in the browser.",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Run TypeScript check, unit tests, and lint without starting a server.",
    )
    return parser.parse_args()


def main() -> int:
    """Run preflight checks and launch the nap39 Next.js application."""
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(line_buffering=True)
    args = parse_args()
    npm_exe = resolve_executable("npm")
    npx_exe = resolve_executable("npx")

    check_environment(PROJECT_ROOT)
    ensure_dependencies(PROJECT_ROOT, npm_exe, force_install=args.install)

    if args.check:
        return run_preflight_checks(PROJECT_ROOT, npm_exe, npx_exe)

    browser_url = f"http://localhost:{args.port}"
    if check_existing_nap39_server(args.host, args.port):
        print(f"[info] nap39 is already running at {browser_url}.")
        report_keepalive_status("localhost", args.port)
        if not args.no_browser:
            webbrowser.open(browser_url)
        return 0

    if is_port_in_use(args.host, args.port) or is_port_in_use("localhost", args.port):
        print(
            f"[error] Port {args.port} is already occupied by another process. Run with `--port 3001`."
        )
        return 1

    if args.prod:
        print("[build] Building Next.js production app...")
        build_res = subprocess.run([npm_exe, "run", "build"], cwd=PROJECT_ROOT)
        if build_res.returncode != 0:
            return build_res.returncode
        server_cmd = [
            npm_exe,
            "run",
            "start",
            "--",
            "-H",
            args.host,
            "-p",
            str(args.port),
        ]
        mode_label = "production"
    else:
        dev_cache_dir = PROJECT_ROOT / ".next" / "dev"
        if dev_cache_dir.exists():
            # Prevent stale Turbopack chunk hashes from triggering HMR reload loops.
            shutil.rmtree(dev_cache_dir, ignore_errors=True)
        server_cmd = [
            npm_exe,
            "run",
            "dev",
            "--",
            "-H",
            args.host,
            "-p",
            str(args.port),
        ]
        mode_label = "development"

    print(f"[start] Launching nap39 ({mode_label}) at {browser_url}...")

    popen_kwargs: dict[str, Any] = {"cwd": PROJECT_ROOT}
    if platform.system() == "Windows":
        popen_kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        popen_kwargs["start_new_session"] = True

    proc = subprocess.Popen(server_cmd, **popen_kwargs)

    watcher = threading.Thread(
        target=wait_and_open_browser,
        args=(proc, args.host, args.port, not args.no_browser),
        daemon=True,
    )
    watcher.start()

    try:
        return proc.wait()
    except KeyboardInterrupt:
        print("\n[stop] Shutting down nap39 server...")
        terminate_process_tree(proc)
        return 0


if __name__ == "__main__":
    raise SystemExit(main())

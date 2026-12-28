#!/usr/bin/env python3
"""
CryptoChat login audit (stdlib only, no installs needed).

Reads the app's store.json (or a JSON-lines server log) and reports:
  1. Logins recorded with a local/private IP (proxy not trusted = real IP lost)
  2. Failed-login bursts per account (brute force)
  3. One IP trying many different accounts (credential stuffing)
  4. Logins from a new device for an account
  5. Server storage events (store_load_failed, store_save_failed, ...)

Usage:
  python3 tools/login_audit.py path/to/store.json
  python3 tools/login_audit.py store.json --csv report.csv --burst 5 --window-min 15
  python3 tools/login_audit.py render-logs.jsonl            # server log mode
"""
from __future__ import annotations

import argparse
import csv
import ipaddress
import json
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional


@dataclass
class Finding:
    severity: str  # "high" | "medium" | "low" | "info"
    kind: str
    detail: str
    when: Optional[str] = None


@dataclass
class Report:
    total: int = 0
    failed: int = 0
    findings: list[Finding] = field(default_factory=list)


def parse_time(value: str) -> Optional[datetime]:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def is_local_or_private(ip: str) -> bool:
    """True for loopback, RFC1918, link-local and unique-local addresses."""
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False  # unknown/garbage is reported separately, not as local
    return addr.is_loopback or addr.is_private or addr.is_link_local or addr.is_unspecified


def load_events(path: str) -> list[dict]:
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    events = data.get("loginEvents", [])
    if not isinstance(events, list):
        raise ValueError("loginEvents is not a list")
    return [e for e in events if isinstance(e, dict)]


def audit_events(events: Iterable[dict], burst: int = 5, window_min: int = 15) -> Report:
    report = Report()
    window = timedelta(minutes=window_min)
    rows = []
    for e in events:
        when = parse_time(str(e.get("createdAt", "")))
        rows.append((when, e))
    rows.sort(key=lambda r: r[0] or datetime.min.replace(tzinfo=timezone.utc))

    report.total = len(rows)
    local_hits: list[Finding] = []
    failures_by_identifier: dict[str, list[datetime]] = defaultdict(list)
    accounts_by_ip: dict[str, set[str]] = defaultdict(set)
    seen_devices: dict[str, set[tuple]] = defaultdict(set)
    bad_ips = 0

    for when, e in rows:
        ip = str(e.get("ipAddress", ""))
        ident = str(e.get("identifier", "")) or "(unknown)"
        status = str(e.get("status", ""))
        ts = when.isoformat() if when else None

        try:
            ipaddress.ip_address(ip)
        except ValueError:
            bad_ips += 1

        if is_local_or_private(ip):
            local_hits.append(
                Finding("medium", "local_ip",
                        f"Login for '{ident}' recorded local/private IP {ip}. "
                        "Real client IP was not captured (check CRYPTOCHAT_TRUST_PROXY / RENDER).",
                        ts)
            )

        if status == "failed":
            report.failed += 1
            if when:
                failures_by_identifier[ident].append(when)
            accounts_by_ip[ip].add(ident)
        else:
            device = (e.get("browser"), e.get("os"), e.get("deviceType"))
            user_key = str(e.get("userId") or ident)
            if seen_devices[user_key] and device not in seen_devices[user_key]:
                report.findings.append(
                    Finding("low", "new_device",
                            f"'{ident}' signed in from a new device: {device[0]} / {device[1]} / {device[2]} (IP {ip}).",
                            ts)
                )
            seen_devices[user_key].add(device)

    # Brute force: N failures for one account inside the window.
    for ident, times in failures_by_identifier.items():
        times.sort()
        start = 0
        flagged = False
        for end in range(len(times)):
            while times[end] - times[start] > window:
                start += 1
            if end - start + 1 >= burst and not flagged:
                report.findings.append(
                    Finding("high", "failed_login_burst",
                            f"{end - start + 1} failed logins for '{ident}' within {window_min} min.",
                            times[end].isoformat())
                )
                flagged = True

    # Credential stuffing: one IP hitting many distinct accounts with failures.
    for ip, idents in accounts_by_ip.items():
        if len(idents) >= max(3, burst) and not is_local_or_private(ip):
            report.findings.append(
                Finding("high", "ip_many_accounts",
                        f"IP {ip} failed logins against {len(idents)} different accounts.")
            )

    report.findings.extend(local_hits[:50])
    if len(local_hits) > 50:
        report.findings.append(Finding("info", "local_ip_more",
                                       f"{len(local_hits) - 50} more local-IP entries not listed."))
    if bad_ips:
        report.findings.append(Finding("medium", "bad_ip", f"{bad_ips} entries have an invalid IP value."))
    return report


def audit_server_log(lines: Iterable[str]) -> Report:
    """Count storage/security events from the server's JSON-lines log."""
    report = Report()
    counts: Counter[str] = Counter()
    first_seen: dict[str, str] = {}
    for line in lines:
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            rec = json.loads(line)
        except json.JSONDecodeError:
            continue
        ev = rec.get("event")
        if not ev:
            continue
        counts[ev] += 1
        first_seen.setdefault(ev, rec.get("timestamp", ""))
    report.total = sum(counts.values())
    severity = {
        "store_load_failed": "high",
        "store_save_failed": "high",
        "store_save_skipped_load_failed": "high",
        "store_dir_unavailable": "high",
        "data_dir_fallback_temp": "high",
    }
    for ev, n in counts.most_common():
        report.findings.append(
            Finding(severity.get(ev, "info"), "server_event",
                    f"{ev}: {n} time(s), first at {first_seen[ev]}")
        )
    return report


def print_report(report: Report, title: str) -> None:
    print(f"== {title} ==")
    print(f"Records: {report.total}   Failed logins: {report.failed}")
    if not report.findings:
        print("No findings.")
        return
    order = {"high": 0, "medium": 1, "low": 2, "info": 3}
    for f in sorted(report.findings, key=lambda x: order.get(x.severity, 9)):
        stamp = f" [{f.when}]" if f.when else ""
        print(f"- {f.severity.upper():6} {f.kind}: {f.detail}{stamp}")


def write_csv(report: Report, path: str) -> None:
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["severity", "kind", "detail", "when"])
        for f in report.findings:
            w.writerow([f.severity, f.kind, f.detail, f.when or ""])


def looks_like_server_log(path: str) -> bool:
    """A server log is JSON lines; store.json is one JSON object."""
    if path.endswith(".jsonl"):
        return True
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                rec = json.loads(line)
            except json.JSONDecodeError:
                return False
            return isinstance(rec, dict) and "event" in rec and "timestamp" in rec
    return False


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("path", help="store.json or a server JSON-lines log")
    ap.add_argument("--burst", type=int, default=5, help="failed logins that count as a burst")
    ap.add_argument("--window-min", type=int, default=15, help="burst window in minutes")
    ap.add_argument("--csv", help="write findings to this CSV file")
    args = ap.parse_args(argv)

    try:
        if looks_like_server_log(args.path):
            with open(args.path, encoding="utf-8") as fh:
                report = audit_server_log(fh)
            title = "Server log"
        else:
            report = audit_events(load_events(args.path), args.burst, args.window_min)
            title = "Login audit"
    except (OSError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2

    print_report(report, title)
    if args.csv:
        write_csv(report, args.csv)
        print(f"CSV written: {args.csv}")
    return 1 if any(f.severity == "high" for f in report.findings) else 0


if __name__ == "__main__":
    raise SystemExit(main())

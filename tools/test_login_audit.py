import json
import os
import tempfile
import unittest

from login_audit import audit_events, audit_server_log, is_local_or_private, load_events, main


def ev(ip="8.8.8.8", ident="a@x.com", status="failed", t="2026-12-28T10:00:00Z", **kw):
    base = {"ipAddress": ip, "identifier": ident, "status": status, "createdAt": t,
            "browser": "Chrome", "os": "Windows", "deviceType": "Desktop", "userId": "u1"}
    base.update(kw)
    return base


class LocalIpTests(unittest.TestCase):
    def test_classifies_addresses(self):
        self.assertTrue(is_local_or_private("127.0.0.1"))
        self.assertTrue(is_local_or_private("::1"))
        self.assertTrue(is_local_or_private("10.0.0.4"))
        self.assertTrue(is_local_or_private("192.168.1.9"))
        self.assertFalse(is_local_or_private("8.8.8.8"))
        self.assertFalse(is_local_or_private("not-an-ip"))


class AuditTests(unittest.TestCase):
    def test_local_ip_is_reported(self):
        r = audit_events([ev(ip="127.0.0.1", status="success")])
        self.assertTrue(any(f.kind == "local_ip" for f in r.findings))

    def test_burst_detected_once(self):
        events = [ev(t=f"2026-12-28T10:0{i}:00Z") for i in range(6)]
        r = audit_events(events, burst=5, window_min=15)
        bursts = [f for f in r.findings if f.kind == "failed_login_burst"]
        self.assertEqual(len(bursts), 1)
        self.assertEqual(r.failed, 6)

    def test_spread_out_failures_are_not_a_burst(self):
        events = [ev(t=f"2026-12-28T{h:02d}:00:00Z") for h in range(8, 14)]
        r = audit_events(events, burst=5, window_min=15)
        self.assertFalse(any(f.kind == "failed_login_burst" for f in r.findings))

    def test_credential_stuffing(self):
        events = [ev(ident=f"user{i}@x.com") for i in range(5)]
        r = audit_events(events)
        self.assertTrue(any(f.kind == "ip_many_accounts" for f in r.findings))

    def test_new_device(self):
        events = [
            ev(status="success", t="2026-12-28T09:00:00Z"),
            ev(status="success", t="2026-12-28T10:00:00Z", browser="Firefox"),
        ]
        r = audit_events(events)
        self.assertTrue(any(f.kind == "new_device" for f in r.findings))

    def test_bad_ip_value(self):
        r = audit_events([ev(ip="???")])
        self.assertTrue(any(f.kind == "bad_ip" for f in r.findings))


class ServerLogTests(unittest.TestCase):
    def test_counts_storage_events(self):
        lines = [
            '{"level":"error","event":"store_load_failed","timestamp":"2026-12-28T18:21:42Z"}',
            '{"level":"error","event":"store_save_failed","timestamp":"2026-12-28T18:10:37Z"}',
            '{"level":"error","event":"store_save_failed","timestamp":"2026-12-28T18:11:22Z"}',
            "CryptoChat server listening on http://localhost:10000",
        ]
        r = audit_server_log(lines)
        save = [f for f in r.findings if "store_save_failed" in f.detail][0]
        self.assertIn("2 time", save.detail)
        self.assertEqual(save.severity, "high")


class CliTests(unittest.TestCase):
    def test_cli_on_store_file(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "store.json")
            with open(p, "w", encoding="utf-8") as fh:
                json.dump({"loginEvents": [ev(ip="10.1.1.1", status="success")]}, fh)
            csv_path = os.path.join(d, "out.csv")
            code = main([p, "--csv", csv_path])
            self.assertEqual(code, 0)  # only medium finding, no high
            self.assertTrue(os.path.exists(csv_path))

    def test_bad_file_returns_error(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "bad.json")
            with open(p, "w", encoding="utf-8") as fh:
                fh.write("{not json")
            self.assertEqual(main([p]), 2)


if __name__ == "__main__":
    unittest.main()

"""Pure publication selection regressions; no GitHub writes."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location(
    "selector", Path(__file__).with_name("select-verified-runtime.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
SHA = "a" * 40

def run(workflow, number=1, **patch):
    return dict(name=m.WORKFLOWS[workflow], path=".github/workflows/" + workflow,
                head_sha=SHA, head_branch="main", event="push",
                head_repository={"full_name": m.REPO},
                repository={"full_name": m.REPO},
                id=100 + number, run_number=number, status="completed",
                conclusion="success") | patch

def inventory():
    return {name: [run(name)] for name in m.WORKFLOWS}

class PublicationTests(unittest.TestCase):
    def test_exact_main_all_gates(self):
        self.assertEqual(m.choose(inventory(), SHA), "101")

    def test_pending_failed_and_missing(self):
        for name in m.WORKFLOWS:
            for patch in ({"status": "in_progress", "conclusion": None},
                          {"conclusion": "failure"}, {"conclusion": "cancelled"}):
                rows = inventory()
                rows[name] = [run(name, **patch)]
                self.assertIsNone(m.choose(rows, SHA))
            rows = inventory()
            rows[name] = []
            self.assertIsNone(m.choose(rows, SHA))

    def test_latest_run_controls_gate(self):
        rows = inventory()
        rows["verification.yml"].append(run("verification.yml", 2, conclusion="failure"))
        self.assertIsNone(m.choose(rows, SHA))
        rows["verification.yml"].append(run("verification.yml", 3))
        self.assertEqual(m.choose(rows, SHA), "103")

    def test_foreign_run_rejected(self):
        for patch in ({"head_sha": "b"*40}, {"head_branch": "feature"},
                      {"event": "pull_request"}, {"path": ".github/workflows/other.yml"},
                      {"head_repository": {"full_name": "example/fork"}},
                      {"repository": {"full_name": "example/fork"}},
                      {"name": "Untrusted release"}, {"run_number": True}):
            rows = inventory()
            rows["verification.yml"] = [run("verification.yml", **patch)]
            with self.assertRaises(ValueError):
                m.choose(rows, SHA)

    def test_incomplete_and_duplicate_inventory(self):
        rows = inventory()
        del rows["commercial-security.yml"]
        with self.assertRaises(ValueError):
            m.choose(rows, SHA)
        rows = inventory()
        rows["verification.yml"] *= 2
        with self.assertRaises(ValueError):
            m.choose(rows, SHA)

    def test_trusted_completed_event_only(self):
        name = "verification.yml"
        base = {"action": "completed", "repository": {"full_name": m.REPO},
                "workflow_run": run(name)}
        self.assertTrue(m.trigger_ok(base, SHA))
        self.assertFalse(m.trigger_ok(base, "b"*40))
        self.assertFalse(m.trigger_ok(base | {"action": "requested"}, SHA))
        self.assertFalse(m.trigger_ok(base | {"repository": {"full_name": "example/fork"}}, SHA))
        for patch in ({"event": "pull_request"}, {"conclusion": "cancelled"},
                      {"head_repository": {"full_name": "example/fork"}},
                      {"head_branch": "other"}):
            self.assertFalse(m.trigger_ok(base | {"workflow_run": run(name, **patch)}, SHA))

if __name__ == "__main__":
    unittest.main()

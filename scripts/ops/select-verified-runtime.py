"""Select an exact trusted main revision for automatic code-only publication.

No deployment, database access, secrets export or commercial activation.
Only GitHub's read API is used here; the existing publisher verifies archives.
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

REPO = "christianagbotah/susuapp"
WORKFLOWS = {
    "verification.yml": "Release verification",
    "commercial-security.yml": "Commercial security acceptance",
    "native-client-qa.yml": "Independent native client QA",
    "native-mobile-binaries.yml": "Independent mobile QA binaries",
    "native-desktop-qa.yml": "Independent desktop client QA",
}

def identity(run, name, sha):
    if not isinstance(run, dict):
        return False
    return (
        run.get("name") == WORKFLOWS[name]
        and run.get("path") == ".github/workflows/" + name
        and run.get("head_sha") == sha
        and run.get("head_branch") == "main"
        and run.get("event") == "push"
        and (run.get("head_repository") or {}).get("full_name") == REPO
        and (run.get("repository") or {}).get("full_name") == REPO
        and type(run.get("id")) is int and run["id"] > 0
        and type(run.get("run_number")) is int and run["run_number"] > 0
    )

def trigger_ok(event, sha):
    if not re.fullmatch(r"[a-f0-9]{40}", sha or ""):
        return False
    if (event.get("repository") or {}).get("full_name") != REPO:
        return False
    run = event.get("workflow_run") or {}
    return (
        event.get("action") == "completed"
        and any(identity(run, name, sha) for name in WORKFLOWS)
        and run.get("status") == "completed"
        and run.get("conclusion") == "success"
    )

def choose(runs_by_workflow, sha):
    if set(runs_by_workflow) != set(WORKFLOWS):
        raise ValueError("Incomplete workflow inventory")
    verified = {}
    for name, runs in runs_by_workflow.items():
        if not isinstance(runs, list) or not all(identity(r, name, sha) for r in runs):
            raise ValueError("Unexpected workflow identity")
        if len({r["id"] for r in runs}) != len(runs) or len({r["run_number"] for r in runs}) != len(runs):
            raise ValueError("Duplicate workflow identity")
        if not runs:
            return None
        latest = max(runs, key=lambda r: r["run_number"])
        if latest.get("status") != "completed" or latest.get("conclusion") != "success":
            return None
        verified[name] = latest["id"]
    return str(verified["verification.yml"])

def gh(*args):
    return json.loads(subprocess.check_output(
        ["gh", "api", *args], text=True, timeout=60))

def current_main():
    return gh("repos/" + REPO + "/git/ref/heads/main")["object"]["sha"]

def workflow_runs(name, sha):
    pages = gh("repos/" + REPO + "/actions/workflows/" + name + "/runs",
               "--method", "GET", "-f", "head_sha=" + sha, "-f", "branch=main",
               "-f", "event=push", "-f", "per_page=100", "--paginate", "--slurp")
    if not isinstance(pages, list) or not pages:
        raise ValueError("Incomplete workflow pagination")
    total = pages[0]["total_count"]
    rows = []
    for page in pages:
        if page["total_count"] != total or not isinstance(page["workflow_runs"], list):
            raise ValueError("Workflow inventory changed")
        rows.extend(page["workflow_runs"])
    if type(total) is not int or total < 0 or total > 1000 or len(rows) != total:
        raise ValueError("Incomplete workflow results")
    return rows

def existing_release(sha):
    tag = "postgres-runtime-" + sha
    refs = gh("repos/" + REPO + "/git/matching-refs/tags/" + tag)
    pages = gh("repos/" + REPO + "/releases", "--method", "GET",
               "-f", "per_page=100", "--paginate", "--slurp")
    if not isinstance(refs, list) or not isinstance(pages, list) or any(not isinstance(p, list) for p in pages):
        raise ValueError("Incomplete publication inventory")
    return bool(refs) or any(r.get("tag_name") == tag for page in pages for r in page)

def main():
    if sys.argv[1:] not in (["select"], ["verify"]):
        raise ValueError("Unexpected selection mode")
    mode = sys.argv[1]
    sha = os.environ.get("GITHUB_SHA", "")
    if (os.environ.get("CI") != "true" or os.environ.get("GITHUB_ACTIONS") != "true"
            or os.environ.get("GITHUB_REPOSITORY") != REPO
            or os.environ.get("GITHUB_REF") != "refs/heads/main"
            or os.environ.get("GITHUB_EVENT_NAME") != "workflow_run"):
        raise ValueError("Trusted main workflow context required")
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
    if not trigger_ok(event, sha):
        raise ValueError("Untrusted workflow trigger")
    if subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip() != sha:
        raise ValueError("Checkout identity mismatch")
    if current_main() != sha:
        if mode == "select":
            return
        raise ValueError("Main advanced during publication")
    run = choose({name: workflow_runs(name, sha) for name in WORKFLOWS}, sha)
    if current_main() != sha:
        if mode == "select":
            return
        raise ValueError("Main advanced during publication")
    if mode == "verify":
        if not run or run != os.environ.get("VERIFIED_RUN") or os.environ.get("RUNTIME_KIND") != "postgres":
            raise ValueError("Exact automatic publication acceptance no longer holds")
        return
    if run and not existing_release(sha):
        print(run)
    elif run:
        print("Existing publication or draft retained; independent reconciliation if incomplete.", file=sys.stderr)

if __name__ == "__main__":
    try:
        main()
    except Exception:
        print("Automatic publication identity or acceptance could not be verified.", file=sys.stderr)
        raise SystemExit(1)

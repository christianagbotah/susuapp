#!/usr/bin/env bash
# Only the trusted main workflow may publish a synthetic preview archive.
# No deployment, database seed, credential export or commercial authorization.
set -euo pipefail
umask 077
[[ ${CI:-} == true && ${GITHUB_ACTIONS:-} == true && ${GITHUB_REPOSITORY:-} == christianagbotah/susuapp && ${GITHUB_REF:-} == refs/heads/main && ( ${GITHUB_EVENT_NAME:-} == workflow_dispatch || ${GITHUB_EVENT_NAME:-} == workflow_run ) && ${GITHUB_SHA:-} =~ ^[a-f0-9]{40}$ && ${VERIFIED_RUN:-} =~ ^[0-9]{1,20}$ ]]
[[ $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
source_root=$(git rev-parse --show-toplevel)
repo=$GITHUB_REPOSITORY
sha=$GITHUB_SHA
kind=${RUNTIME_KIND:-preview}
case "$kind" in
 preview) api_group=isusu-api-runtime; api_asset=isusu-api-runtime.tar.gz; expected_count=3 ;;
 postgres) api_group=isusu-postgres-api-runtime; api_asset=isusu-postgres-api-runtime.tar.gz; expected_count=4 ;;
 *) echo 'Unsupported runtime kind' >&2; exit 1 ;;
esac
tag=$kind-runtime-$sha
d="$RUNNER_TEMP/isusu-durable-$kind-$sha"
assets=("$api_asset" isusu-web-runtime.tar.gz RUNTIME-SHA256SUMS.txt)
if [[ $kind == postgres ]]; then assets+=(isusu-postgres-runtime-manifest.txt); fi
check_ci(){
  if [[ $GITHUB_EVENT_NAME == workflow_run ]]; then (cd "$source_root"; python3 scripts/ops/select-verified-runtime.py verify); fi
  # A PR run, another branch, or a historical commit is never publication authority.
  gh run view "$VERIFIED_RUN" -R "$repo" --json name,headSha,headBranch,event,conclusion,jobs |
    python3 -c 'import json,sys; r=json.load(sys.stdin); assert r["name"]=="Release verification" and r["headSha"]==sys.argv[1] and r["headBranch"]=="main" and r["event"] in ("push","workflow_dispatch") and r["conclusion"]=="success"; j={x["name"]:x["conclusion"] for x in r["jobs"]}; assert set(j)=={"domain","postgres-domain","web","commercial-web"} and all(x=="success" for x in j.values())' "$sha"
  gh run list -R "$repo" --commit "$sha" --limit 100 --json name,headSha,headBranch,event,conclusion |
    python3 -c 'import json,sys; names={r["name"] for r in json.load(sys.stdin) if r["headSha"]==sys.argv[1] and r["headBranch"]=="main" and r["event"] in ("push","workflow_dispatch") and r["conclusion"]=="success"}; required={"Release verification","Commercial security acceptance","Independent native client QA","Independent mobile QA binaries","Independent desktop client QA"}; assert required<=names, "Missing exact trusted main workflow acceptance"' "$sha"
  [[ $(gh api "repos/$repo/git/ref/heads/main" --jq .object.sha) == "$sha" ]]
}
case "${1:-}" in
 prepare)
  check_ci
  [[ ! -e "$d" ]]; mkdir -m 700 "$d"
  gh run download "$VERIFIED_RUN" -R "$repo" -n "$api_group" -n isusu-web-runtime -D "$d"
  python3 - "$d" "$kind" "$sha" <<'PY'
import hashlib,pathlib,re,sys,shutil
root=pathlib.Path(sys.argv[1])
kind,sha=sys.argv[2:4]
assert kind in ("preview","postgres")
groups=[("isusu-api-runtime",{"isusu-api-runtime.tar.gz","isusu-preview.db"},"isusu-api-SHA256SUMS","isusu-api-runtime.tar.gz")] if kind=="preview" else [("isusu-postgres-api-runtime",{"isusu-postgres-api-runtime.tar.gz","isusu-postgres-runtime-manifest.txt"},"isusu-postgres-SHA256SUMS","isusu-postgres-api-runtime.tar.gz")]
groups.append(("isusu-web-runtime",{"isusu-web-runtime.tar.gz"},"isusu-web-SHA256SUMS","isusu-web-runtime.tar.gz"))
def digest(p):
    with p.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
out=root/"publish"
out.mkdir(mode=0o700)
lines=[]
for group,expected,manifest,asset in groups:
    folder=root/group
    assert {p.name for p in folder.iterdir()}==expected|{manifest}
    assert all(p.is_file() and not p.is_symlink() for p in folder.iterdir())
    seen=set()
    for row in (folder/manifest).read_text().splitlines():
        m=re.fullmatch(r"([a-f0-9]{64})  ([A-Za-z0-9.-]+)",row)
        assert m and m[2] in expected and m[2] not in seen
        seen.add(m[2]);assert digest(folder/m[2])==m[1]
    assert seen==expected
    # The synthetic SQLite fixture must not be included in a durable public release.
    shutil.copyfile(folder/asset,out/asset)
    lines.append(digest(out/asset)+"  "+asset)
    if group=="isusu-postgres-api-runtime":
        name="isusu-postgres-runtime-manifest.txt"
        assert (folder/name).read_text()=="database_engine=postgresql\ncommit="+sha+"\n"
        shutil.copyfile(folder/name,out/name)
        lines.append(digest(out/name)+"  "+name)
(out/"RUNTIME-SHA256SUMS.txt").write_text("\n".join(lines)+"\n")
print("Verified API/web runtime archives; no database fixture selected")
PY
  ;;
 publish)
  check_ci
  cd "$d/publish"
  [[ $(find . -maxdepth 1 -type f | wc -l) == "$expected_count" ]]
  sha256sum -c RUNTIME-SHA256SUMS.txt
  # Never replace an existing tag/release or publish a partially uploaded release.
  # The API query succeeds even when no matching reference exists.
  [[ $(gh api "repos/$repo/git/matching-refs/tags/$tag" --jq 'length') == 0 ]]
  [[ $(gh api --paginate "repos/$repo/releases?per_page=100" --jq ".[] | select(.tag_name == \"$tag\") | .id" | wc -l) == 0 ]]
  gh release create "$tag" -R "$repo" --target "$sha" --draft --prerelease --title "iSusuPro verified $kind runtime ${sha:0:8}" --notes "Exact trusted main release verification run $VERIFIED_RUN. API and web runtime only; synthetic preview, no database, live payment or commercial deployment authority."
  gh release upload "$tag" -R "$repo" "${assets[@]}"
  gh release view "$tag" -R "$repo" --json assets,isDraft,isPrerelease,tagName | python3 -c 'import json,sys,pathlib,hashlib; r=json.load(sys.stdin); assert r["isDraft"] and r["isPrerelease"] and r["tagName"]==sys.argv[1]; files=set(sys.argv[2:]); assert len(r["assets"])==len(files) and {x["name"] for x in r["assets"]}==files;
for a in r["assets"]:
 p=pathlib.Path(a["name"]); assert a["size"]==p.stat().st_size
 with p.open("rb") as f: assert a["digest"]=="sha256:"+hashlib.file_digest(f,"sha256").hexdigest()
' "$tag" "${assets[@]}"
  check_ci
  gh release edit "$tag" -R "$repo" --draft=false --prerelease
  [[ $(gh api "repos/$repo/git/ref/tags/$tag" --jq .object.sha) == "$sha" ]]
  echo "Durable verified runtime release published; deployment remains a separate operation."
  ;;
 *) exit 1 ;;
esac

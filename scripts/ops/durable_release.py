"""Fail-closed durable recovery verification for project-owned runtime cleanup.
No secrets or production configuration. The operator supplies private receipts
from actual checksum-verified downloads, not an Actions artifact-expiry date.
"""
import re
import subprocess
import json

SHA=re.compile(r"^[a-f0-9]{40}$")
DIGEST=re.compile(r"^[a-f0-9]{64}$")
REPO="christianagbotah/susuapp"
REQUIRED={
 "preview":{"isusu-api-runtime.tar.gz","isusu-web-runtime.tar.gz","RUNTIME-SHA256SUMS.txt"},
 "postgres":{"isusu-postgres-api-runtime.tar.gz","isusu-web-runtime.tar.gz","isusu-postgres-runtime-manifest.txt","RUNTIME-SHA256SUMS.txt"},
 "pilot":{"isusu-subscription-pilot.tar.gz","RUNTIME-SHA256SUMS.txt"},
}
def validate_receipt(sha,kind,receipt,release,tag_commit):
    if not SHA.fullmatch(sha) or kind not in REQUIRED or not isinstance(receipt,dict):return False
    tag=kind+"-runtime-"+sha
    if receipt.get("tag")!=tag or receipt.get("verified_download") is not True or tag_commit!=sha:return False
    if release.get("tagName")!=tag or release.get("isDraft") is not False or release.get("isPrerelease") is not True:return False
    files=receipt.get("assets")
    assets=release.get("assets")
    if not isinstance(files,dict) or set(files)!=REQUIRED[kind] or not isinstance(assets,list):return False
    if len(assets)!=len(files) or any(not isinstance(a,dict) for a in assets):return False
    by_name={a.get("name"):a for a in assets}
    if set(by_name)!=set(files):return False
    for name,p in files.items():
        if not isinstance(p,dict) or type(p.get("size")) is not int or p["size"]<=0 or not isinstance(p.get("sha256"),str) or not DIGEST.fullmatch(p["sha256"]):return False
        a=by_name[name]
        if a.get("size")!=p["size"] or a.get("digest")!="sha256:"+p["sha256"]:return False
    return True

def durable_ok(sha,kind,receipts,source):
    try:
        receipt=receipts.get(sha,{})
        tag=kind+"-runtime-"+sha
        if not SHA.fullmatch(sha) or kind not in REQUIRED or receipt.get("tag")!=tag:return False
        release=json.loads(subprocess.check_output(["gh","release","view",tag,"-R",REPO,"--json","tagName,isDraft,isPrerelease,assets"],text=True,timeout=30))
        ref=subprocess.check_output(["git","-C",str(source),"ls-remote","origin","refs/tags/"+tag],text=True,timeout=30).splitlines()
        if len(ref)!=1:return False
        commit,name=ref[0].split()
        return name=="refs/tags/"+tag and validate_receipt(sha,kind,receipt,release,commit)
    except (OSError,ValueError,TypeError,AttributeError,subprocess.SubprocessError):
        return False

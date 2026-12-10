import unittest
import hashlib,pathlib,re,subprocess,sys,tempfile
from copy import deepcopy
from durable_release import validate_receipt,REQUIRED
SHA="a"*40
TAG="preview-runtime-"+SHA
FILES={name:{"size":100,"sha256":"b"*64} for name in REQUIRED["preview"]}
RECEIPT={"tag":TAG,"verified_download":True,"assets":FILES}
RELEASE={"tagName":TAG,"isDraft":False,"isPrerelease":True,"assets":[{"name":n,"size":100,"digest":"sha256:"+"b"*64} for n in FILES]}
class RecoveryTests(unittest.TestCase):
    def test_exact_receipt(self):
        self.assertTrue(validate_receipt(SHA,"preview",RECEIPT,RELEASE,SHA))
    def test_postgres_exact_assets_and_kind(self):
        tag="postgres-runtime-"+SHA
        files={n:{"size":100,"sha256":"b"*64} for n in REQUIRED["postgres"]}
        receipt={"tag":tag,"verified_download":True,"assets":files}
        release={**RELEASE,"tagName":tag,"assets":[{"name":n,"size":100,"digest":"sha256:"+"b"*64} for n in files]}
        self.assertTrue(validate_receipt(SHA,"postgres",receipt,release,SHA))
        self.assertFalse(validate_receipt(SHA,"preview",receipt,release,SHA))
        release["assets"]=[a for a in release["assets"] if a["name"]!="isusu-postgres-runtime-manifest.txt"]
        self.assertFalse(validate_receipt(SHA,"postgres",receipt,release,SHA))
    def test_missing_and_unverified_download(self):
        for receipt in ({},{**RECEIPT,"verified_download":False},{**RECEIPT,"assets":{}}):
            self.assertFalse(validate_receipt(SHA,"preview",receipt,RELEASE,SHA))
    def test_wrong_commit_or_environment(self):
        self.assertFalse(validate_receipt(SHA,"preview",RECEIPT,RELEASE,"c"*40))
        self.assertFalse(validate_receipt(SHA,"pilot",RECEIPT,RELEASE,SHA))
    def test_changed_release_asset(self):
        for patch in ({"size":99},{"digest":"sha256:"+"c"*64},{"name":"extra"}):
            r=deepcopy(RELEASE);r["assets"][0].update(patch)
            self.assertFalse(validate_receipt(SHA,"preview",RECEIPT,r,SHA))
        for field,value in (("isDraft",True),("isPrerelease",False)):
            self.assertFalse(validate_receipt(SHA,"preview",RECEIPT,{**RELEASE,field:value},SHA))
    def test_missing_or_duplicate_assets(self):
        for assets in (RELEASE["assets"][:-1],RELEASE["assets"]+[RELEASE["assets"][0]]):
            self.assertFalse(validate_receipt(SHA,"preview",RECEIPT,{**RELEASE,"assets":assets},SHA))
class PublicationTests(unittest.TestCase):
    def prepare(self,kind,wrong_commit=False,extra=False):
        source=pathlib.Path(__file__).with_name("publish-synthetic-preview.sh").read_text()
        code=re.search(r"<<'PY'\n(.*?)\nPY",source,re.S).group(1)
        # Support Python 3.9 in this local fixture without modifying the publisher.
        if not hasattr(hashlib,"file_digest"):
            code="import hashlib\nhashlib.file_digest=lambda f,alg: hashlib.new(alg,f.read())\n"+code
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory)
            if kind=="postgres":
                api="isusu-postgres-api-runtime"
                files={api+".tar.gz":b"archive fixture","isusu-postgres-runtime-manifest.txt":("database_engine=postgresql\ncommit="+("c"*40 if wrong_commit else SHA)+"\n").encode()}
                checksum="isusu-postgres-SHA256SUMS"
            else:
                api="isusu-api-runtime"
                files={api+".tar.gz":b"archive fixture","isusu-preview.db":b"fixture excluded"}
                checksum="isusu-api-SHA256SUMS"
            for group,entries,manifest in [(api,files,checksum),("isusu-web-runtime",{"isusu-web-runtime.tar.gz":b"web fixture"},"isusu-web-SHA256SUMS")]:
                folder=root/group;folder.mkdir()
                for name,data in entries.items():(folder/name).write_bytes(data)
                (folder/manifest).write_text("".join(hashlib.sha256(data).hexdigest()+"  "+name+"\n" for name,data in entries.items()))
            if extra:(root/api/"unexpected.txt").write_text("unexpected")
            result=subprocess.run([sys.executable,"-c",code,str(root),kind,SHA],capture_output=True)
            if wrong_commit or extra:
                self.assertNotEqual(result.returncode,0)
            else:
                self.assertEqual(result.returncode,0,result.stderr.decode())
                self.assertEqual({p.name for p in (root/"publish").iterdir()},REQUIRED[kind])
    def test_both_publication_types(self):
        self.prepare("preview")
        self.prepare("postgres")
    def test_refuse_wrong_manifest_or_extra_file(self):
        self.prepare("postgres",wrong_commit=True)
        self.prepare("postgres",extra=True)
if __name__=="__main__":unittest.main()

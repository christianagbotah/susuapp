import unittest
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
if __name__=="__main__":unittest.main()

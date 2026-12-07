import importlib.util
import unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('audit',Path(__file__).with_name('check-commercial-audit.py'))
audit=importlib.util.module_from_spec(spec);spec.loader.exec_module(audit)
class AuditTests(unittest.TestCase):
    def test_npm(self):
        data={'metadata':{'vulnerabilities':{'info':0,'low':0,'moderate':1,'high':2,'critical':0,'total':3}}}
        self.assertEqual(audit.counts('npm',data)['high'],2)
        data['metadata']['vulnerabilities']['total']=1
        with self.assertRaises(ValueError):audit.counts('npm',data)
    def test_bun(self):
        self.assertEqual(audit.counts('bun',{'fixture':[{'severity':'critical'},{'severity':'high'}]})['critical'],1)
        self.assertEqual(audit.counts('bun',{})['high'],0)
    def test_invalid(self):
        for engine,data in [('npm',{}),('bun',{'error':'unavailable'}),('bun',{'fixture':[{'severity':'unrecognized'}]})]:
            with self.assertRaises(ValueError):audit.counts(engine,data)
if __name__=='__main__':unittest.main()

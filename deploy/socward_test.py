import runpy, unittest
from pathlib import Path
import lab
sensor=runpy.run_path(str(Path(__file__).with_name("soc-sensor.py")))

class TestTelemetry(unittest.TestCase):
    def test_version(self):
        for v in [b"rackward v1.20.0-socward.2 (built unknown)", b"SOCward v2.1", b"SOCward v3"]:
            self.assertTrue(sensor["supported"](v))
        self.assertFalse(sensor["supported"](b"rackward v1.20.0-lab.6"))
        self.assertFalse(sensor["supported"](b"rackward v2.1"))

    def test_summary_fields(self):
        def read(path, query):
            self.assertNotIn("full_log", query["_source"])
            return {"hits":{"hits":[{"_source":{"@timestamp":"2026-01-01T00:00:00Z","agent":{"name":"node"},"rule":{"description":"Example","level":4},"full_log":"unwanted"}}]}}
        self.assertEqual(sensor["summaries"](read),[dict(Time="2026-01-01T00:00:00Z",Host="node",Title="Example",Level="4")])
    def test_update_target(self):
        self.assertEqual((lab.REPO,lab.BRANCH),("a22tech/socward","main"))

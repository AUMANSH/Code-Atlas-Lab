import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import unittest

from atlas import resolved, scan, save_atomic, parse_python


class AtlasTests(unittest.TestCase):
    def test_relative_import_resolves_module_and_package(self):
        self.assertEqual(resolved("a.b.reader",[1,"",["helpers"],8],{"a.b","a.b.helpers"}),
                         [("a.b",8),("a.b.helpers",8)])

    def test_import_from_package_top(self):
        self.assertEqual(resolved("a",[1,"child",[],4],{"a","a.child"},True),[("a.child",4)])

    def test_syntax_errors_are_explicit(self):
        self.assertFalse(parse_python(b"def (")["ok"])

    def test_snapshot_reuses_unchanged_blobs_and_drops_deleted_files(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)
            def git(*args):
                return subprocess.run(["git","-C",d,*args],check=True,capture_output=True).stdout
            git("init","-q")
            git("config","user.email","test@example.invalid")
            git("config","user.name","Test")
            (path/"src/pkg").mkdir(parents=True)
            (path/"src/pkg/__init__.py").write_text("from . import util\n")
            (path/"src/pkg/util.py").write_text("def read():\n    return 1\n")
            (path/"src/pkg/blank.py").write_text("# second module\n")
            git("add",".")
            git("commit","-qm","baseline")
            with sqlite3.connect(":memory:") as db:
                first=scan(path,"HEAD","src",db)
                self.assertEqual(first["scan"],{"parsed":3,"reused":0})
                self.assertEqual(first["links"][0]["target"],"pkg.util")
                git("rm","src/pkg/blank.py")
                (path/"src/pkg/util.py").write_text("def read():\n    return 2\n")
                git("add",".")
                git("commit","-qm","changed")
                second=scan(path,"HEAD","src",db)
                self.assertEqual(second["scan"],{"parsed":1,"reused":1})
                self.assertNotIn("pkg.blank",[n["id"] for n in second["nodes"]])
                self.assertNotEqual(first["built_at_commit"],second["built_at_commit"])

    def test_atomic_writer_replaces_previous_result(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/"snapshot.json"
            save_atomic(path,{"value":"a"})
            save_atomic(path,{"value":"b"})
            self.assertEqual(json.loads(path.read_text()),{"value":"b"})


if __name__=="__main__":
    unittest.main()

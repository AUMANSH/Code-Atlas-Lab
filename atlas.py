"""Build searchable, versioned import maps from committed Python source."""
from __future__ import annotations

import argparse
import ast
import io
import json
import os
from pathlib import Path, PurePosixPath
import sqlite3
import subprocess
import sys
import tempfile
import tokenize


def git(repo, *args):
    return subprocess.run(
        ["git", "-C", str(repo), *args], check=True, capture_output=True, timeout=45
    ).stdout


def parse_python(data):
    try:
        encoding, _ = tokenize.detect_encoding(io.BytesIO(data).readline)
        source = data.decode(encoding)
        tree = ast.parse(source)
    except (ValueError, SyntaxError, LookupError, RecursionError):
        return {"ok": False, "symbols": [], "imports": []}
    symbols = [
        {"name": node.name, "line": node.lineno}
        for node in tree.body
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
    ]
    imports = []
    for n in ast.walk(tree):
        if isinstance(n, ast.Import):
            imports.extend([0, a.name, [], n.lineno] for a in n.names)
        elif isinstance(n, ast.ImportFrom):
            imports.append([n.level, n.module or "", [a.name for a in n.names], n.lineno])
    return {"ok": True, "symbols": symbols, "imports": imports, "lines": len(source.splitlines())}


def module_name(path, prefix):
    tail = path.removeprefix(prefix)
    sections = list(PurePosixPath(tail[:-3]).parts)
    if sections and sections[-1] == "__init__":
        sections.pop()
    return ".".join(sections) if all(x.isidentifier() for x in sections) else ""


def resolved(source, row, modules, is_package=False):
    level, name, aliases, line = row
    if level:
        directory = source.split(".") if is_package else source.split(".")[:-1]
        if not directory or level > len(directory):
            return []
        root = directory[:len(directory) - level + 1]
        if name:
            root.append(name)
        base = ".".join(root)
    else:
        base = name
    targets = [x for x in (f"{base}.{alias}" for alias in aliases) if x in modules]
    if base in modules:
        targets.append(base)
    return [(x, line) for x in sorted(set(targets)) if x != source]


def scan(repo, rev, prefix, db):
    commit = git(repo, "rev-parse", "--verify", "--end-of-options", rev + "^{commit}").decode().strip()
    prefix = prefix.strip("/") + "/" if prefix.strip("/") else ""
    picked = []
    docs = []
    for record in git(repo, "ls-tree", "-rlz", commit).split(b"\0"):
        if not record:
            continue
        meta, _, raw = record.partition(b"\t")
        mode, obj, key, size = meta.split()
        path = raw.decode("utf-8", errors="replace")
        if mode not in (b"100644", b"100755") or obj != b"blob":
            continue
        if path.endswith((".md", ".rst")) and len(docs) < 2500:
            docs.append({"path":path,"blob":key.decode(),"bytes":int(size)})
        if not path.startswith(prefix) or not path.endswith(".py") or int(size) > 500_000:
            continue
        module = module_name(path, prefix)
        if module:
            picked.append((path, key.decode(), module))
    if not picked:
        raise ValueError("No eligible Python files at this commit and prefix.")
    if len(picked) > 10000 or len({x[2] for x in picked}) != len(picked):
        raise ValueError("Select a narrower package prefix (max 10,000 distinct modules).")
    db.execute("CREATE TABLE IF NOT EXISTS parse_cache (key TEXT PRIMARY KEY, payload TEXT NOT NULL)")
    modules = {x[2] for x in picked}
    nodes, links, warnings = [], {}, []
    parsed_count = 0
    for path, blob, module in picked:
        key = f"atlas1:{sys.version_info.major}.{sys.version_info.minor}:{blob}"
        cached = db.execute("SELECT payload FROM parse_cache WHERE key=?", (key,)).fetchone()
        if cached:
            item = json.loads(cached[0])
        else:
            item = parse_python(git(repo, "cat-file", "blob", blob))
            db.execute("INSERT OR IGNORE INTO parse_cache VALUES (?,?)", (key, json.dumps(item)))
            parsed_count += 1
        if not item["ok"]:
            warnings.append(path)
        nodes.append({"id":module,"label":module,"source_file":path,"blob":blob,
                      "symbols":item["symbols"],"lines":item.get("lines",0)})
        for row in item["imports"]:
            for target,line in resolved(module,row,modules,path.endswith("/__init__.py") or path=="__init__.py"):
                links.setdefault((module,target),set()).add(line)
    db.commit()
    return {"format":"code-atlas-v1","directed":True,"built_at_commit":commit,
            "scope":prefix,"nodes":nodes,"docs":docs,"parse_warnings":warnings,
            "scan":{"parsed":parsed_count,"reused":len(picked)-parsed_count},
            "links":[{"source":a,"target":b,"relation":"imports","lines":sorted(lines)}
                     for (a,b),lines in sorted(links.items())]}


def save_atomic(path, data):
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as handle:
        temporary=Path(handle.name)
        try:
            json.dump(data,handle,separators=(",",":"),ensure_ascii=True)
            handle.flush()
            os.fsync(handle.fileno())
            handle.close()
            os.replace(temporary,path)
        finally:
            temporary.unlink(missing_ok=True)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("repo",type=Path)
    p.add_argument("--rev",default="HEAD")
    p.add_argument("--prefix",default="src")
    p.add_argument("--out",type=Path,default=Path(".atlas"))
    args=p.parse_args()
    try:
        args.out.mkdir(parents=True,exist_ok=True)
        (args.out/"versions").mkdir(exist_ok=True)
        with sqlite3.connect(args.out/"parse.sqlite",timeout=15) as db:
            snapshot=scan(args.repo,args.rev,args.prefix,db)
        version=args.out/"versions"/(snapshot["built_at_commit"]+".json")
        save_atomic(version,snapshot)
        save_atomic(args.out/"latest.json",snapshot)
        print(f"{snapshot['built_at_commit'][:12]}: {len(snapshot['nodes'])} modules, "
              f"{len(snapshot['links'])} import edges, {snapshot['scan']['parsed']} parsed, "
              f"{snapshot['scan']['reused']} reused -> {version}")
    except (OSError,ValueError,sqlite3.Error,subprocess.SubprocessError) as exc:
        p.exit(2,f"Scan failed: {exc}\n")


if __name__ == "__main__":
    main()

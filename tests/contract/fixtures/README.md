# Contract fixtures

Verbatim `vir --json` output. Never hand-edit — recapture:

```sh
# Public repo: keep only notes already published on virwiki.dev (the vir repo's
# site/src/content/docs/vault). "project is vir" is not enough: some vir notes
# describe unreleased plans. Read the result before committing it.
VIR=~/projects/vir   # a vir checkout, freshly fetched
vir query "vir query retrieval embeddings" --json --limit 40 | python3 -c 'import json,subprocess,sys; pub={p.split("/vault/")[1] for p in subprocess.check_output(["git","-C",sys.argv[1],"ls-tree","-r","--name-only","origin/main","site/src/content/docs/vault"],text=True).split()}; sys.stdout.write(json.dumps([h for h in json.load(sys.stdin) if h["path"] in pub], separators=(",",":"), ensure_ascii=False))' "$VIR" > query.json
# with Ollama STOPPED (kill `ollama serve`), pins {reachable: false, model: null}:
vir doctor --json > doctor-ollama-down.json
# with Ollama UP but the embed model removed (`ollama rm nomic-embed-text`,
# re-pull after!), pins the 0.14.0 probe semantics {reachable: true, model: null}:
vir doctor --json > doctor-ollama-probe-failed.json
```

Doctor fixtures captured 2026-07-31 against vir-cli 0.14.0;
query.json captured 2026-12-24 against vir-cli 0.45.1.

Review fixtures (`review-*.json`) captured 2026-09-29 against vir-cli 0.23.0:

```sh
# read-only against the real vault. Public repo: the fixture keeps only the vir
# project's own notes (counts left as-is); never commit other projects' notes
vir review --audited --json | python3 -c 'import json,sys; q=json.load(sys.stdin); q["items"]=[i for i in q["items"] if i["project"]=="vir"]; sys.stdout.write(json.dumps(q, separators=(",",":")))' > review-queue.json
# action fixtures: run in a throwaway sandbox HOME (temp config pointing at a temp vault
# with one demo note), never the real vault
HOME="$SB" vir review --approve=patterns/demo-note-abc12345.md --json > review-approve.json
HOME="$SB" vir review --reject=patterns/demo-note-abc12345.md --json > review-reject.json
HOME="$SB" vir review --restore=demo-note-abc12345.md --json > review-restore.json
# with a live pid written to $SB/.vir/vir.lock (busy payload goes to stderr, exit 1):
HOME="$SB" vir review --approve=patterns/demo-note-abc12345.md --json 2> review-busy.json
```

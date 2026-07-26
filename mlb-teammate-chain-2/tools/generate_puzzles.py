"""
Curates a bank of daily-challenge puzzles from data/*.json rosters.

A "good" puzzle: two well-known players (long careers, unambiguous names)
whose shortest teammate-chain distance is in a reasonable range (2-4 hops
-- 1 is trivial, 5+ risks feeling unsolvable for a daily game).

Output: data/daily-puzzles.json, an ordered array consumed by app.js.
Puzzle N is picked deterministically from days-since-launch, so run this
once to seed a few months' worth, then re-run (it skips existing pairs)
whenever you want to top up the bank.
"""
import json
import glob
import random
from collections import deque

random.seed(42)  # reproducible curation runs

DATA_DIR = "/home/claude/mlbchain/data"
OUT_PATH = f"{DATA_DIR}/daily-puzzles.json"
MIN_PAR, MAX_PAR = 2, 4
MIN_APPEARANCES = 15          # career-length proxy for "well known enough"
TARGET_COUNT = 90


def load_dict():
    aliases = json.load(open(f"{DATA_DIR}/aliases.json"))
    dict_ = {}
    for f in glob.glob(f"{DATA_DIR}/*.json"):
        if f.endswith("manifest.json") or f.endswith("aliases.json") or f.endswith("daily-puzzles.json"):
            continue
        teams = json.load(open(f))
        for t in teams:
            players = [aliases.get(p, p) for p in t["players"]]
            for p in players:
                dict_.setdefault(p, []).append([t["team"], players])
    return dict_


def build_edges(dict_):
    edges = {}
    for player, entries in dict_.items():
        e = edges.setdefault(player, {})
        for team_label, roster in entries:
            for other in roster:
                if other == player:
                    continue
                e.setdefault(other, set()).add(team_label)
    return edges


def bfs_distance(origin, dest, edges, max_depth=6):
    if origin == dest:
        return 0
    visited = {origin}
    q = deque([(origin, 0)])
    while q:
        node, d = q.popleft()
        if d >= max_depth:
            continue
        for nb in edges.get(node, {}):
            if nb in visited:
                continue
            if nb == dest:
                return d + 1
            visited.add(nb)
            q.append((nb, d + 1))
    return None


def main():
    dict_ = load_dict()
    edges = build_edges(dict_)

    candidates = [
        p for p in dict_
        if len(dict_[p]) >= MIN_APPEARANCES and not any(c.isdigit() for c in p)
    ]
    print(f"{len(candidates)} candidate endpoints out of {len(dict_)} total players")

    existing = []
    seen_pairs = set()
    try:
        existing = json.load(open(OUT_PATH))
        seen_pairs = {(p["origin"], p["dest"]) for p in existing}
    except FileNotFoundError:
        pass

    puzzles = list(existing)
    usage = {}
    for p in puzzles:
        usage[p["origin"]] = usage.get(p["origin"], 0) + 1
        usage[p["dest"]] = usage.get(p["dest"], 0) + 1

    MAX_USAGE = 3
    attempts = 0
    max_attempts = TARGET_COUNT * 200

    while len(puzzles) < TARGET_COUNT and attempts < max_attempts:
        attempts += 1
        a, b = random.sample(candidates, 2)
        if (a, b) in seen_pairs or (b, a) in seen_pairs:
            continue
        if usage.get(a, 0) >= MAX_USAGE or usage.get(b, 0) >= MAX_USAGE:
            continue
        dist = bfs_distance(a, b, edges, max_depth=MAX_PAR)
        if dist is None or dist < MIN_PAR or dist > MAX_PAR:
            continue
        seen_pairs.add((a, b))
        usage[a] = usage.get(a, 0) + 1
        usage[b] = usage.get(b, 0) + 1
        puzzles.append({
            "id": len(puzzles),
            "origin": a,
            "dest": b,
            "par": dist,
        })

    random.shuffle(puzzles)

    for i, p in enumerate(puzzles):
        p["id"] = i

    json.dump(puzzles, open(OUT_PATH, "w"), indent=2)
    print(f"Wrote {len(puzzles)} puzzles to {OUT_PATH} ({attempts} attempts)")
    print("Sample:")
    for p in puzzles[:8]:
        print(f"  #{p['id']}: {p['origin']} -> {p['dest']} (par {p['par']})")


if __name__ == "__main__":
    main()

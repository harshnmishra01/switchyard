# Switchyard | Multi-agent rail scheduling

[Launch the dispatch lab](https://harshnmishra01.github.io/switchyard/) · [Solver](docs/planning.js) · [Test suite](test) · [CI](https://github.com/harshnmishra01/switchyard/actions)

Two trains can each follow a shortest path and still collide. Switchyard compares three ways to plan journeys, shows where independent routes break down, and computes the minimum sum of arrival times under station and track constraints.

The browser lab includes an editable 17-station network, six scenarios, a playback timeline, conflict log, scenario links, JSON export and local saves. Open **Six-train exchange** and run the comparison. Solo paths cost 24 train-ticks but collide. CBS finds a valid schedule costing 29 with the final arrival at tick 8.

| Strategy | Search space | Role |
| --- | --- | --- |
| Solo BFS | Individual stations | Baseline and lower bound |
| Joint A* | Tuples of train positions | Exact reference for up to three trains |
| Conflict-Based Search (CBS) | Constraint sets and time-expanded paths | Exact solutions for up to six trains within the search budget |

## Run the project

Use Node.js 24. No package installation, accounts or API keys are needed.

```sh
git clone https://github.com/harshnmishra01/switchyard.git
cd switchyard
npm test
npm run benchmark
node scripts/solve.js example.json cbs
npm start
```

Visit http://127.0.0.1:8080 or open docs/index.html directly. Hosted mode uses Web Workers and cancels obsolete searches. File mode computes synchronously. GitHub Pages runs the frontend and routing engine. The optional local API runs independently for scripted experiments.

## Reproduce a scenario through the API

Export a network from the editor or use [example.json](example.json). Each pair in trips specifies a start and a destination. Consecutive letters in a line create undirected links. Closed stations lose every incident link.

```sh
node -e "console.log(JSON.stringify({input:require('./example.json'),method:'cbs'}))" | \
  curl -s -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:8080/api/runs
curl -s http://127.0.0.1:8080/api/runs
curl -s http://127.0.0.1:8080/api/runs/1
```

The [HTTP service](server/http.js) validates requests, runs at most two jobs concurrently in worker threads and stores input, timing and full playback frames in SQLite. GET lists the latest 30 summaries or retrieves a single run by ID. POST accepts cbs, joint or solo and returns 201 with an ID and result. Invalid JSON or scenarios return 400, oversized bodies 413, unsupported media types 415 and saturated workers 429. This local, single-user service has no authentication. Keep it on loopback.

## How conflict resolution works

1. Find an individual shortest path for each train. Pad shorter paths at the destination when checking collisions.
2. Pop the least-cost plan from a binary heap. Find the first shared station or opposite traversal of a track.
3. Create two child nodes, each forbidding one participant's move or occupancy at that tick. Recompute only that train's path using A* over (station, tick).
4. Repeat until a conflict-free plan is popped. Every legal solution must avoid at least one side of the conflict, so branching preserves coverage. Each node cost is a lower bound for all its descendants. Late station constraints also delay permanent parking.

Each low-level search needs at most the last constrained tick plus V−1 further steps. After the last constraint a simple path suffices. With horizon H, this gives O(H(V+E) log(HV)) time and O(HV) search space for a single route. The constraint tree can grow exponentially. The lab caps CBS at 1,500 tree nodes or 150,000 low-level pops and joint search at 5,000 expansions. A **limit** means the answer is unknown. Only proven disconnection or exhausted search yields **impossible**.

## Benchmark and test methodology

The [benchmark](scripts/benchmark.js) warms each strategy once, reports the median of 11 timed runs and checks agreement on the optimal cost. Timings depend on hardware. The in-browser comparison shows single-run timings. Search counters for CBS and joint A* measure different operations.

- [Oracle tests](test/solver.test.js) check joint A* against independent Bellman-Ford relaxation on 432 routing problems.
- [CBS tests](test/planning.test.js) compare 144 ordered ring cases against joint A* and audit the presets.
- [Service tests](test/api.test.js) exercise real HTTP, workers, SQLite restart recovery and error responses.
- [Controller tests](test/controls.test.js) exercise the scripts using a minimal DOM substitute.

## Try the counterexamples

1. On **Central crossing**, choose Solo BFS. Advance to tick 3. The eastbound and westbound trains both occupy D. Their independent travel times add up to 14.
2. Switch to Joint A*. One train takes the loop. The arrivals now sum to 16, with the last train arriving on tick 8.
3. Close B to disconnect A. Restore stations and select **Wait or collide**. Here waiting one tick costs less than going around the loop.

## Design

[TrackGraph, Dispatcher and MinHeap](docs/solver.js) are independent of the browser. [The yard](docs/yard.js) defines links as strings of adjacent station IDs. [The UI](docs/app.js) consumes a sequence of position arrays, one per tick.

- **TrackGraph** builds adjacency sets and computes a reverse BFS distance table from each goal. Closing a station removes incident links.
- **Dispatcher** searches ordered tuples of positions. Every unfinished train moves one edge or waits. Arrived trains park permanently. Recursive move generation rejects shared stations and opposite traversals before expanding the rest of a tuple. Following a departing train is legal.
- **MinHeap** accepts a comparator. A* prioritizes the smallest estimated total cost, breaking ties in favor of more progress. A map records the best known cost per tuple. Stale heap entries are skipped. Parent pointers reconstruct the schedule.

### Why this is optimal

A step costs the number of trains still travelling at its start. Adding those charges counts exactly one unit for every tick before each train arrives. The objective is the **sum of arrival times**, not the last arrival.

The sum of solo distances is a lower bound because ignoring other trains can only remove constraints. Each unfinished train can decrease its distance by at most one per tick, so the heuristic is consistent. The first goal popped is optimal. Time need not appear in the state because closures are fixed during a search. Waiting in place with every train cannot improve cost.

### Limits and verification

For k trains on V stations and E links, preprocessing takes O(k(V + E)) time. At most V^k ordered states exist, each with up to (maximum degree + 1)^k candidate moves. Heap operations cost O(log H) for H queued entries. This exponential growth is why the demo uses at most three trains for joint A*. The model assumes unit travel times and point-sized trains. It is an educational simulator.


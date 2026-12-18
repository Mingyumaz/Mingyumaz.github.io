# P4sim website: change log and development guide

The P4sim project site is a hand-written static sub-site of this personal site (Jekyll with al-folio; before 2026-12-15 a Hexo blog). This file records what has been built so far, how it is built and published, and how to keep developing it.

| | |
|---|---|
| Live site | <https://mingyumaz.github.io/p4sim/> |
| Pages | Overview `/p4sim/` · Inside the switch `/p4sim/inside/` · Tools `/p4sim/tools/` · Roadmap `/p4sim/roadmap/` |
| Source | [`source/p4sim/`](../source/p4sim/) in this repository |
| Generator | None for these pages: `bin/build.sh` copies `source/p4sim/` to `_site/p4sim/` as it is, after Jekyll has built the personal pages. The replay data of the Tools page comes from a run of p4sim-tools, through `bin/p4sim-tools-run.py` (see How the Tools page works) |
| Publishing | [`.github/workflows/pages.yml`](../.github/workflows/pages.yml), on every push to `main` |
| Project | [RoboNets-Dresden/p4sim](https://github.com/RoboNets-Dresden/p4sim); overview and roadmap last checked against release v3.0.0 (`da31e57`, 2026-12-18), Inside the switch against its changes since v2.4.0, the Tools page against p4sim-tools 0.1.0 (`65c30a1`, 2026-12-18) |

## Change log

### 2026-12-18 · P4sim 3.0 and p4sim-tools 0.1.0

Brings the pages up to [release v3.0.0](https://github.com/RoboNets-Dresden/p4sim/releases/tag/v3.0.0) (published 2026-12-18, tag on `da31e57`) and the Tools page to [p4sim-tools 0.1.0](https://github.com/RoboNets-Dresden/p4sim-tools/releases/tag/v0.1.0) (tag on `65c30a1`). The sources are the release notes and the README, `doc/switch.md` (Queue traces), `doc/parallel.md`, `doc/examples.md`, `doc/mininet-queues.md`, `doc/TODO.md` and `test/Readme.md` of the tag, with `git diff v2.4.0 v3.0.0`.

- Overview:
  - features: "Timing and queues" names the queue traces; "Tested in five builds" (was four) adds Unison 3.46.1 and has 387 test cases;
  - get started: tested with Unison for ns-3 3.39 and 3.46.1 too;
  - examples: 43, with `p4-bottleneck` under "Queues & telemetry";
  - testing: 24 suites with 387 cases, 25 with Unison (408) or MPI (399); the queue traces, raw frames from packet sockets and the fat-tree comparison of `run-tests.sh` in their groups; scope: changes from another Unison system now use the switch's clock, and parallel runs under congestion can differ by a few nanoseconds;
  - roadmap cards: v2.4, v3.0, Later, Ideas; v2.3 is on the roadmap page only.
- Roadmap: a v3.0 card from the release notes (highlights, fixes, changed behaviour); the meta description says v1.0 to v3.0. "Later" loses BMv2's meters and queues on the switch's clock, which shipped, gains MPI runs that repeat under congestion (`doc/TODO.md`), and links the fixes proposed to Unison (#15).
- `style.css`: the timeline stops move to 89 / 91 %: the v3.0 card ends at 90 % of the line at 1280 px and at 93 % at 375 px, the Later dot is at 91 and 93 %, Ideas at 96 and 98 %. Asset links `?v=20261218`.
- Tools: the requirements name P4sim 3.0.0 for the records and samples of the queues (was: `main` since #183), and release 0.1.0 takes the place of "No release yet".
- Inside the switch: no change but the asset links. 3.0 does not change what the page shows: the v1model, PSA and PIFO examples give the same results bit for bit as 2.4.0.

### 2026-12-18 · Release label v3.0.0

The hero of the overview links [release v3.0.0](https://github.com/RoboNets-Dresden/p4sim/releases/tag/v3.0.0) (published 2026-12-18, tag on `da31e57`) instead of v2.4.0. The attribute table of the overview drops `ChannelType` and `EnableTracing`, which 3.0 removed; a script that sets one now stops. Nothing else changed: the features, counts, examples and roadmap cards of the overview, the roadmap page and Inside the switch still describe release v2.4.0, as the table above says.

### 2026-12-17 · Inside the switch: four walkthroughs beyond one PIFO, in tabs

Chapter 4's second sub-chapter, "Trees, shaping, and PIFO approximations" (`#ch4-more`), holds four walkthroughs in tabs (`.sched-tabs`), one stage at a time instead of four stacked: A the trees of PIFOs (`#ch4-tree`), and three new ones. Sources: `doc/switch.md` (PIFOs, PIFO trees), `doc/examples.md`, `examples/p4src/hpfq/`, `examples/p4src/stfq/`, `examples/p4src/shaping/` and `examples/p4src/pifo_approx/` on `main` at `e0343ed`.

- **B · Tree vs one PIFO** (`#ch4-hpfq`, prefix `hv-`): `p4-pifo-hpfq`'s two switches side by side, one PIFO with the ranks of `stfq.p4` (weights 1:1:2) and the tree `root(a(a1,a2),b)` with the ranks of `hpfq.p4`, both on port 3, the 100 Mbps port to Host 3 (`flowtable_0.txt`). Each flow keeps packets waiting: when a packet leaves a switch, its flow sends the next one to that switch, so the two switches get the same flows, not the same packets (the example feeds both the same Poisson traffic). All frames have one length, and the ranks are in frame lengths: `stfq.p4` adds length × cost, with the costs 2, 2 and 1, so A1 and A2 add 2 per packet and B1 1; `hpfq.p4` has the cost 2 at both levels, so the tree adds 1 in units of two lengths. The `MAX_AHEAD` drops are left out. Steps: 1 the two switches fill; 2 12 frame times, 25:25:50 % on both; 3 A1 stops: both rows say "draining A1" until its packets have left both switches, then both counts restart in the same frame time, 33:67 % on the PIFO and 50:50 % on the tree; 4 six more frame times and the measured 33.3 / 66.7 and 50.0 / 50.0 %.
- **C · Shaping** (`#ch4-shaping`, prefix `sh-`): `p4-pifo-shaping`'s tree `root(a,b)` on port 2, the 100 Mbps port to Host 2, class A at the root with rank0 0, class B with 1. The example's hosts send 80 Mbps of UDP payload on average (1042-byte frames, Poisson; 83.0 / 17.0 Mbps of frames measured without a limit); the animation uses 1500-byte frames, and A1 and B1 each send in 4 of 5 frame times, shifted. Step 1 priority without a limit, 80:20 %; 2 `NodeRates=a:30Mbps`: a new bucket starts full (`utils/p4-pifo-tree.h`), so A's first packet passes at once; the bucket gains 450 bytes per frame time (30 % of a 1500-byte frame), and a reference to `a` enters the root once it holds 1500: `ABBBABBABB`, 30:70 %; 3 B1 stops: from the frame after its last packet, A 30 % and the port idles 70 % (dashed cells); 4 burst 3000 bytes after A1 paused: two frames back to back, then one per 1500 bytes of tokens, 40 % in these ten frame times. The bucket is checked once per frame time (P4sim lets a reference pass at any nanosecond) and fills up to the burst only while no reference waits, so the rate holds over time (as GCRA in `doc/switch.md`).
- **D · SP-PIFO and AIFO** (`#ch4-approx`, prefix `ap-`): the ranks `7 1 · 4 8 · 2 5 · 7 0 · 4 9 · 1 8 · 6`, six pairs and one, two per frame time, into a PIFO, SP-PIFO and AIFO; the ports are busy at first, and from the second pair on each sends one per frame time. SP-PIFO with 4 queues (8 in `sp_pifo.p4`), AIFO with C = 8 (128 in `aifo.p4`), k = 1/8 and a window of 16 ranks; SP-PIFO's bounds 1, 3, 5, 7 and AIFO's window are preset, each on its own (no one history leads to both). SP-PIFO: push-up, and one push-down (rank 0, all bounds − 2), after which priorities 6 to 4 have the bounds 2, 5 and 6 but last took 4, 7 and 8: a bound is not the last rank its queue took, and `sp_pifo_push_downs` counts the shifts, not inversions. AIFO admits a packet if c < C and (c ≤ C/8 or q ≤ (C − c)/(7C/8)); the window takes the dropped ranks too, and it is drawn as each arrival saw it, with the rank it replaces in amber. The PIFO sends `1 2 0 4 1 4 5 6 7 7 8 8 9`; SP-PIFO `1 2 0 4 1 4 6 5 7 8 7 8 9`, two packets before a smaller rank (amber), both after a push-up (rank 9 raises priority 4's bound, so 8 goes above the waiting 7; rank 8 raises priority 5's, so 6 goes above the waiting 5), while the push-down finds priority 7 empty; AIFO `7 1 4 8 2 5 0 4 1 6` and drops 7, 9 and 8. The ribbons hold all 13 packets, and only a port that sends lights up. The sequence was checked with a small simulation of these simplified models (4 queues, C = 8), not with P4sim packet traces. Step 5 quotes `p4-pifo-las` and `p4-pifo-edf` with ns-3.39 and the default arguments.
- **Tabs**: buttons with `role="tab"`, arrow keys, Home and End; a link to a panel's id (`#ch4-shaping`) opens its tab; a click puts the panel's id in the address. The script gives the panels `role="tabpanel"`, `aria-labelledby` and `tabindex="0"` (with a focus ring), so the keyboard reaches a panel's text before its player. A hidden player stops (`Player.suspend()`: the step stops, the observer lets go of the stage and drops reports that are still queued); showing it calls `Player.resume()`, which observes the stage anew, and its first report plays the current step once in view; without IntersectionObserver it plays at once. Without JavaScript the tabs are hidden and the four walkthroughs follow each other, each with an `h4.sched-title`.
- **Engine**: the player starts at its current step when it scrolls in (`go(this.i)`, was `go(0)`); new shared helpers for walkthroughs that step frame time by frame time: `Lane` (a PIFO or FIFO drawn as a lane), `Ribbon` (what a port sent), `setShares` (bars and percentages).
- The hero and the Open Graph text say nine walkthroughs; the description says that SP-PIFO and AIFO approximate a PIFO. Tab A now shows port 3, and B1's `rank2` as unused. Asset links `?v=20261217c`.
- **Review**: Codex (OpenAI) reviewed #21 and #22 (port numbers, rank units, the bucket's start, SP-PIFO's bounds, AIFO's window and admission, tab resume, panel focus, wording); this PR fixes what it found.
- **Checked** in the built-in browser at 1024 px and 375 px (the stage scrolls, the page does not), in both themes, every step's end state jumped to directly, tab switching by click, keys and address, and no console errors.

### 2026-12-17 · Versioned asset links

Right after the trees of PIFOs went live, a browser showed the new "Inside the switch" page with the old `inside.js` from its cache: the new player had no chapter and stood still. GitHub Pages sends `Cache-Control: max-age=600`, so a browser may reuse a cached CSS or JavaScript file for up to 10 minutes, also with a newer page. All four pages now load `assets/*.css` and `assets/*.js` with `?v=20261217`; see [2. Edit](#2-edit) for when to change it.

### 2026-12-17 · Inside the switch: trees of PIFOs

Chapter 4 gets a second walkthrough, "Trees of PIFOs" (`#ch4-tree`, prefix `tr-`), in place of its static step 6. Sources: `doc/switch.md` (PIFO trees), `utils/p4-pifo-tree.h` and `examples/p4src/hpfq/hpfq.p4` on `main` at `e0343ed`.

- **Shape:** `Tree=root(a(a1,a2),b)`, the tree of `p4-pifo-hpfq`. Flows A1 and A2 (class `a`, leaves `a1` = 0 and `a2` = 1) and B1 (leaf `b` = 2) use the colours of flows 1 to 3.
- **Rules,** as `PifoTree`: a packet enters its leaf with the rank of the leaf's level, and each node above gets a reference to its child with the rank of its own level, all at once; of equal ranks the earlier element goes first. The port pops the root's smallest reference, then the smallest element of the node that it names, down to a leaf, whose head leaves.
- **Ranks,** as `hpfq.p4` for packets of one size and equal weights: rank0 = max(V0, finish of the class), rank1 = max(V of the class, finish of the flow), rank2 = rank1; each finish becomes rank + 1. The egress moves V0 and V of the class up to `deq_rank0` and `deq_rank1`.
- **Steps:** 1 the shape; 2 one packet of A1 and its two references; 3 a burst of A1, then A2 and B1 (A2's reference passes A1's in `a`, B1's go in between class `a`'s at the root); 4 one dequeue from the root down; 5 three more, where the root's reference that came with A1's second packet lets A2's packet out (`deq_rank0` = 1, its own `rank0` = 3); 6 A2 and B1 send more, and Host 3 receives A1 B1 A2 B1 A1 B1 A2 B1 A1 B1 A2 (V0 = 5, V a = 2, V b = 4 at the end). The text of step 6 covers what `p4-pifo-hpfq` measures, full trees, `NodeLimits` and `NodeRates`.
- **Chapter 4's PIFO walkthrough** now has 5 steps; step 4 names `p4-pifo-minrate`, `p4-pifo-las`, `p4-pifo-edf` and the live model, which step 6 named before. The hero says six walkthroughs.
- **Checked** in the built-in browser at 1024 px and 375 px (the stage scrolls, the page does not), in both themes, every step jumped to directly (the end states that reduced motion shows), and no console errors.

### 2026-12-16 · Tools page

A page for [p4sim-tools](https://github.com/RoboNets-Dresden/p4sim-tools), the companion repository that runs P4sim experiments from one YAML file.

- **Page:** `tools/index.html`, linked from the topnav of every page and from a card in the Overview's Workflow section ("Or without C++"). The hero, an animated walkthrough of one scenario, nine cards with the keys of a scenario, and how to run the example.
- **Walkthrough:** the file `fat-tree-web-search.yaml` on the left, a fat tree with k = 4 on the right (20 switches, 16 hosts, 48 links). Five steps light up the keys they explain: Network, Routes (the four equal paths of ECMP), Traffic (the 50 flows of the web search workload and the queues, replayed from the run), Telemetry (an INT probe hop by hop) and Checks (the 8 checks of `expect`).
- **Data:** a real run, not made-up numbers. `bin/p4sim-tools-run.py` reads the results of one run of the example and writes `assets/tools-run.js` and the two generated regions of the page.
- **Size:** `tools.css`, `tools.js` and `tools-run.js` are 32.6 KB, 11.2 KB with gzip; the page loads them only on itself.

### 2026-12-15 · Personal site: from Hexo to al-folio

- The pages around the P4sim site (home, publications, projects) are now built by Jekyll with the [al-folio](https://github.com/alshedivat/al-folio) starter (v1.x): `_config.yml`, `_pages/`, `_projects/`, `_bibliography/papers.bib`, `_data/`. Hexo, the Fluid theme and the "Hello World" post were removed.
- `source/p4sim/`, `source/Hong-Lou-Meng/` and `source/Wu-Shi-Shi-Tou-Ji/` did not move and did not change. Jekyll does not read `source/` (`exclude`); `bin/build.sh` copies the three folders into `_site/` after the Jekyll build, and the workflow checks with `diff -r` that the copies are the same.
- `pages.yml` now also runs on pull requests (build and check only, no deploy).
- Dependabot follows the Ruby gems and the GitHub Actions; npm is not used any more.

### 2026-12-14 · Overview hero: width, colours, cleanup

Review fixes for the walkthrough below.

- **Width:** the Overview's hero and topbar go back to the 1120 px `.wrap` of the other sections and pages. Before, `motion.css` widened both to 1390 px on the Overview only, so its topbar did not line up with the other pages. Below 960 px the diagram is at most 740 px wide and starts at the left edge of the text.
- **Colours:** the colours that carry meaning on the board are now `--b-*` tokens on `.bench` in `motion.css`: the stages, the header fields, the control plane and the text on the board. The SVG takes them through classes instead of fixed values. Near-duplicate shades are merged:
  - Eth `#deadff` → `#dbabff`;
  - IPv4 `#81caff` → `#69b7ff`;
  - payload `#37f4ce` → `#5fe0cc`;
  - the control pulse `#bd8cff` → `#bf9aff`;
  - the board text → `#e8f4ff`.
- **Cleanup:** `style.css` loses the unused rules of the old hero figure (`.hero-figure`, `.pipeline`; 22 lines, 1.8 KB). `motion.css` merges repeated selectors and media queries: the base rules first, then the widths from wide to narrow, then motion.
- **Size:** `motion.css` and `pipeline.js` are 20.9 KB, 6.8 KB with gzip. With the removed `style.css` rules, the Overview loads about 19 KB more CSS and JS than before the walkthrough.

### 2026-12-14 · Isometric packet walkthrough

- Replaced the three independent moving symbols with one synchronized packet walkthrough, a projected chassis, an illustrative packet inspector, native stage selectors and playback controls.
- Kept the Overview copy and links. Added a fallback that exposes all three code panels when scripting is disabled.
- No changes to the Roadmap, Inside the switch or the shared player and theme scripts.

### 2026-12-14 · P4sim 2.4

Brings the three pages up to [release v2.4.0](https://github.com/RoboNets-Dresden/p4sim/releases/tag/v2.4.0) (published 2026-12-13, tag on `f68967e`). The release notes and the README, `doc/parallel.md`, `doc/performance.md` (Parallel runs), `doc/examples.md`, `doc/getting-started.md`, `doc/switch.md`, `test/Readme.md`, `doc/TODO.md`, `.github/workflows/docker.yml`, `model/p4-controller.h` and `model/custom-p2p-net-device.h` of the tag are the sources, with `git diff v2.3.0 v2.4.0`. `main` already has p4sim pull requests #172 to #175 after the tag (parallel results under congestion, a weekly CI check, the clock of changes from another system, the README's longer feature list); the pages describe the release, with the two exceptions below, so the roadmap has no "Next" card.

- Overview:
  - features: three new cards, "Parallel runs" (Unison for ns-3 and MPI, 6.8 times as fast with eight threads on a k=8 fat tree), "Debugging in simulated time" and "Tested in four builds", so the grid has twelve cards (four rows of three); "Programmable scheduling" says that the flow table can set the token buckets;
  - get started: BMv2 1.15.9; the note under the steps names the parallel builds and `doc/parallel.md`;
  - attribute table: new `ClassOfServiceQueues` and `ThriftAddress`; `FlowTablePath` and `QueueScheduler` name `set_node_rate` and `set_node_limit`; `TransferBufferSize` also with `EnableVoqFabric`; `EnableSwap` also waits for the output queues of a PNA NIC;
  - examples: 42, plus `p4-multithread` (Unison) and `p4-mpi` (MPI) under a new filter "Parallel runs"; `p4-benchmark` names `--threads` and `--mpi`;
  - testing: 24 suites with 374 cases, 25 with Unison (395) or MPI (386); CI with ns-3.39, ns-3.49, ns-3.49 with MPI and Unison 3.39; a new group "Parallel runs" (`p4-mtp-helper`, `p4-mpi`), and Thrift servers, custom headers and wrong topology files in their groups; scope: two items on the limits of parallel runs;
  - roadmap cards: v2.3, v2.4, Later, Ideas; v2.2 is on the roadmap page only.
- Roadmap: a v2.4 card from the release notes (highlights, fixes, changed behaviour); the meta description says v1.0 to v2.4. "Later" gains the parallel items of `doc/TODO.md` (Unison's hybrid simulator, BMv2's meters and queues on the switch's clock when another system changes it, MPI partitions by traffic) and loses what shipped: the PIFO-tree buckets from the flow table (`set_node_rate`, `set_node_limit`), and one frame copy less, which shipped in 2.3 already (`80fca54` is in v2.3.0; `doc/TODO.md` dropped the item in `f477dc6`). "Speed" keeps the few commands that only the Python CLI runs and gains fewer allocations per packet. "Ideas" loses the transfer buffer with the VOQ traffic manager.
- `style.css`: the timeline stops move to 87 / 89 %: the v2.4 card ends at 88 % of the line at 1280 px and at 91 % at 375 px, the Later dot is at 89 and 91.5 %, Ideas at 95.5 and 97 %. Move them again when a release is added.
- Inside the switch, only where 2.4 changed what it shows: in chapter 5, steps 3 and 5 describe the protocol chain of p4sim #170 (the custom header's protocol field takes the value it displaced; the round trip works on layers 2 to 4, before or after the header there; after IPv4 the IPv4 length counts the custom header; the receiver takes off only the Ethernet and the custom header). The animation already drew this chain, also in the "after IPv4" mode, which works since 2.4. Chapter 4, step 6 names `set_node_rate`. The other chapters show default paths that 2.4 did not change; the live model already let the first packet of a rate-limited queue leave at once, as 2.4 does.
- Two statements rest on `main` after the tag, about behaviour that v2.4.0 already has: "Debugging in simulated time" follows the feature list of p4sim #175 (the calls it names are in v2.4.0: `P4Controller::ViewP4SwitchFlowTableInfo()`, `BmLogLevel`); "without congestion" in "Parallel runs" and on the v2.4 card follows `doc/parallel.md` of #172, measured with 2.4.0: under congestion, events in the same nanosecond can run in another order, so arrival times can differ. The release notes promise the same packets without that condition.
- Unchanged, as `git diff v2.3.0 v2.4.0` shows: the architecture figure, the files shown in the code tabs, and the `p4-basic-tunnel` lines of chapter 5.

### 2026-12-13 · Release label v2.4.0

The hero of the overview links [release v2.4.0](https://github.com/RoboNets-Dresden/p4sim/releases/tag/v2.4.0) (published 2026-12-13, tag on `f68967e`) instead of v2.3.0. Nothing else changed: the features, counts, examples and roadmap cards of the overview, the roadmap page and Inside the switch still describe release v2.3.0, as the table above says.

### 2026-12-07 · Inside the switch for P4sim 2.3

Brings `/p4sim/inside/` up to [release v2.3.0](https://github.com/RoboNets-Dresden/p4sim/releases/tag/v2.3.0): the PIFO schedulers (new in 2.2) get a chapter and a mode in the live model, and chapters 1 and 2 show the ports, digests, drop port and copies as 2.3 has them. Sources: `README.md`, `doc/switch.md` (PIFOs, PIFO trees, drop port, copies), `doc/examples.md` and `examples/p4src/stfq/stfq.p4` of the tag.

- Hero: five chapters; the chapter links add "04 Programmable scheduling".
- Chapter 1 (6 steps instead of 5):
  - step 1: the four ports are switched-Ethernet ports, part of the switch; bridge ports connect to other ns-3 modules, and one switch can mix both; a label on the stage says so;
  - new step 6 "Learn from the data plane": the program sends a digest, the digest callback of `P4Controller` adds the rule (as `p4-l2-learning` does with MAC addresses); `LearningTable` does the same inside the switch. On the stage the digest goes to the control plane and the rule comes back into the table.
- Chapter 2: step 4 names `mark_to_drop()` and `DropPort` (511); step 5 points to chapters 3 and 4; step 7 says that the pipeline core replicates since 2.3 and that a packet and its copies go back into the pipeline at most 4096 times at one point in time.
- New chapter 4 "Programmable scheduling" (6 steps), prefix `p-`: one PIFO per port (`ns3::P4PifoScheduler`), the ranks of start-time fair queueing as in `p4-pifo-stfq`, push in by rank, smallest rank first and the virtual time, fair queueing of a burst, a full PIFO that drops the largest rank (6 packets in the picture; the text also explains `MAX_AHEAD`), and a tree of PIFOs (`ns3::P4PifoTreeScheduler`, `NodeRates`). Each packet carries its rank and its flow (`f1`), and Host 1 counts per flow.
- Custom headers move to chapter 5 (`#ch5`); the "Run it yourself" section changes its background so that the sections still alternate.
- Live model (chapter 3): a `QueueScheduler` select with strict priority or a PIFO with fair-queueing ranks, and a fifth preset "Fair queueing (PIFO)". In PIFO mode the queue-3 limit is disabled, the lanes show the PIFO and each flow's packets in it, the labels drop "→ q1", and the column "Dropped: queue" becomes "Dropped: rank". Rules and expected results are below.
- `inside.css`: the select of the live model, disabled checkboxes, the flow tag on chapter-4 packets.

### 2026-12-07 · P4sim 2.3

Brings the overview and the roadmap up to [release v2.3.0](https://github.com/RoboNets-Dresden/p4sim/releases/tag/v2.3.0) (published 2026-12-06, tag on `f8bd16f`). The release notes and the README, `doc/examples.md`, `doc/getting-started.md`, `doc/switch.md`, `doc/installation.md`, `doc/performance.md`, `test/Readme.md` and `doc/TODO.md` of the tag are the sources. `main` already has p4sim pull requests #149 and #150, and #151 and #152 are open; none of them is on the pages, which describe the release only, so the roadmap has no "Next" card.

- Overview:
  - hero: release v2.3.0;
  - features: the pipeline core replicates packets as V1model; `./ns3 build` compiles the P4 programs in `scratch/`; V1model's direct meters count simulation time with the BMv2 that `install.sh` builds; a mirroring session can go to a port and a multicast group; "Built for scale" names the field fast path (fat trees 1.3 times as fast), `NS3_PROFILE=release` and fat trees with 500 switches;
  - architecture table: the pipeline core with replication, example `p4-multicast --arch=3`;
  - get started, step 4: the copies go to `scratch/my-switch/`, and the build compiles `my.p4`, as in `doc/getting-started.md` of the tag;
  - workflow: `./ns3 build` compiles a program in `scratch/`; attribute table: new `DropPort`;
  - examples: 42, with `p4-int` (under "Queues & telemetry") and `p4-pifo-minrate` (under "Scheduling & AQM"); `p4-multicast` names `--arch=3`;
  - testing: 24 suites with 310 cases; drop ports under "Packets"; scope: the pipeline core has no output queues and replicates, the 4096-pass limit, direct meters on simulation time with the patched BMv2, the open-file limit raised by P4sim;
  - roadmap cards: v2.2, v2.3, Later, Ideas; v2.1 is on the roadmap page only.
- Roadmap: a v2.3 card from the release notes (highlights, fixes, changed behaviour). "Later" loses the items that shipped (replication in the pipeline core, direct meters, token buckets per port, the minimum-rate example, field lookups once per program, the file-descriptor limit) and keeps what `doc/TODO.md` still lists: a CLI command for the PIFO-tree buckets, one frame copy less, the last CLI-only flow-table commands, and the BMv2 fixes for upstream, now with the meter clock, the field fast path and action profiles. "Ideas" loses the drop port and the port-and-group mirroring session.
- `style.css`: the timeline stops move to 85 / 87 %: the v2.3 card ends at 87 % of the line at 1280 px and at 90 % at 375 px, the Later dot is at 88 and 90.5 %, Ideas at 94 and 95.5 %. Move them again when a release is added.
- Inside the switch: unchanged in this change; its chapters describe the default path, which 2.3 did not change. The entry above brings it to 2.3.
- Unchanged, as `git diff v2.2.0 v2.3.0` shows: the architecture figure and the files shown in the code tabs. `doc/tutorials.md` changed only in how to run your own solution (now from `scratch/`).
- Open items: the question about the width of the queueing timestamps is answered (`doc/switch.md`: `enq_timestamp` and `deq_timedelta` are 32 bits and wrap after 4.29 s) and removed.

### 2026-12-03 · P4sim 2.2

Brings the three pages up to [release v2.2.0](https://github.com/RoboNets-Dresden/p4sim/releases/tag/v2.2.0) (published 2026-12-03, tag on `e128901`, also `main`). The release notes and the README, `doc/examples.md`, `test/Readme.md`, `doc/TODO.md`, `doc/performance.md`, `doc/latency-model.md` and `doc/switch.md` of the tag are the sources. p4sim has no open pull request, so the roadmap has no "Next" card.

- Overview:
  - hero: release v2.2.0;
  - features: three new cards, "Programmable scheduling" (`QueueScheduler`, PIFOs, PIFO trees, CoDel and RED), "Latency of real targets" (target profiles, learning tables) and "Built for scale" (flow tables in the process, the BMv2 log patch, `doc/performance.md`), so the grid has nine cards; "Runtime control" names `StartThriftServer`;
  - how it works: the output queues can be a PIFO; the switch runs the flow-table file in the process, and only a file with a command that only the CLI knows goes to the CLI;
  - attribute table: new `FlowTableLoader`, `StartThriftServer`, `QueueScheduler`, `TargetProfile` and the learning-table attributes; `FlowTablePath`, `QueueBufferSize` and `ThriftPort` follow the README;
  - examples: 40; a new filter "Scheduling & AQM" holds `p4-codel`, `p4-red` and the five `p4-pifo-*` examples; `p4-benchmark` is under "Topologies";
  - testing: 24 suites with 271 cases; new groups "Queue schedulers" (`p4-queue-scheduler`) and "Target profiles" (`p4-latency`), and `p4-flow-table-loader` under "Switch set-up"; scope: cut-through only with `cut-through-reference`, the `tofino-like` profile, schedulers only on V1model and PSA, about 330 switches per 1024 file descriptors; the "in review" link is gone;
  - roadmap cards: v2.1, v2.2, Later, Ideas; v2.0 is on the roadmap page only.
- Roadmap: a v2.2 card from the release notes (highlights, fixes, changed behaviour). The "Next" card (pull request #114) is gone: target profiles shipped in 2.2, and nothing is in progress, so the legend has no "In progress" either. "Later" gains the queue-scheduler follow-ups and the speed items of `doc/TODO.md`, and loses "an optimised build" (`doc/performance.md`: BMv2 is already built with `-O2`). "Ideas" gains target profiles beyond the two that ship, and a `P4QueueDisc`.
- Inside the switch: chapter 1 says that the switch runs the flow-table file itself; chapter 3 says that the eight priority queues are the default and links to the queue schedulers. The animations are unchanged.
- `style.css`: the colour stops of the roadmap's timeline move to 78 / 82 %: green beside the released cards (the v2.2 card ends at 80 % of the line at 1280 px and at 83 % at 375 px), violet at Later (its dot at 81 and 84 %), then grey towards Ideas (92 and 93 %). Move them again when a release is added.
- Unchanged, as `git diff v2.1.0 v2.2.0` shows: the architecture figure, the files shown in the code tabs, and the examples of 2.1 with their descriptions.
- Open items: three questions for the P4sim code are answered and removed: the default scheduler counts the drops at a full queue (`GetDrops()`), `p4-firewall` loads `firewall.json`, and `doc/p4sim.rst` cites the right authors.

### 2026-12-02 · New repository address

P4sim moved from `HapCommSys/p4sim` to [RoboNets-Dresden/p4sim](https://github.com/RoboNets-Dresden/p4sim) on 2026-12-02 (p4sim pull request #131). GitHub redirects the old links, but the pages now name the new address, so that clones, issues and pull requests go straight there.

- 72 links on the three pages now point to `RoboNets-Dresden/p4sim`: 48 on the overview, 9 on Inside the switch and 15 on the roadmap. They cover the GitHub buttons, the clone commands, the files on `main`, the releases and compare views, the issues, the pull requests and the license. The 3 links in this file changed too.
- The footer of the three pages reads "Developed at RoboNets-Dresden, TU Dresden" and links to the new organization (before: HapCommSys).
- Unchanged: the 3 links to `HapCommSys/p4sim-artifact-icns3`, because that repository has not moved.
- The content is unchanged; the pages still describe release v2.1.0.

### 2026-11-28 · P4sim 2.1

Brings the overview and the roadmap up to [release v2.1.0](https://github.com/RoboNets-Dresden/p4sim/releases/tag/v2.1.0) (published 2026-11-28, tag on `b071e13`). `main` had nothing after the tag. The release notes, the README, `doc/examples.md`, `test/Readme.md` and `doc/TODO.md` of the tag are the sources.

- Overview:
  - hero facts: ns-3.39 to 3.49 (without "(main)": v2.1.0 supports both), release v2.1.0;
  - features: ten examples follow the p4lang tutorials (with a link to `doc/tutorials.md`); the PSA and PNA externs; `P4Controller` on V1model, PSA and PNA; reproducible random numbers and meters;
  - how it works: the control-plane paragraph names the Thrift server and `P4RuntimeApi`, as the figure does; the port cards follow the README's "Architectural Overview": switched-Ethernet ports first, "recommended", closer to a real port; bridge ports connect most easily to other ns-3 modules;
  - architecture figure: P4sim's `doc/figures/p4sim-architecture.drawio.svg` (from p4sim #85) replaces `p4sim-arch.png`, with a new alt text and caption; the note on the old branch names is gone. `og:image` points to a PNG export of it, since link previews need a raster image;
  - examples: 32, new `p4-multicast`, `p4-psa-ecmp`, `p4-mri`, `p4-ecn` and `p4-psa-meter`;
  - testing: 21 suites with 167 cases, CI with ns-3.39 and ns-3.49, an "Externs" group (`p4-externs`), 154 of p4c's 221 BMv2 STF programs match BMv2; scope: PNA has no `recirculate()` or `mirror_packet()`, V1model direct meters count wall-clock time, target profiles are in review;
  - roadmap cards: v2.0, v2.1, Next (pull request #114), Later; v1.0 is on the roadmap page only, so that the grid keeps four cards.
- Roadmap: a v2.1 card with the highlights, fixes, documentation and license, and the changed interface of the release notes. "Next" is open p4sim pull request #114 (target profiles: per-packet latency, cut-through, learning tables), and links to `v2.1.0...main`. "Later" and "Ideas" come from `doc/TODO.md`: PSA externs shipped in 2.1 (#102) and left "Later"; cut-through and the timing per stage left "Ideas" for #114; new are V1model direct meters on simulation time, the PSA direct externs and the PNA `Counter` once p4c compiles them, and the smaller gaps of `doc/TODO.md`.
- The attribute table and the code tabs were checked and are unchanged: the README's Switch Parameters, the lines of `p4-v1model-ipv4-forwarding.cc` shown in the tab and its flow table did not change between `488dd6b` and v2.1.0.
- `style.css`: the colour stops of the roadmap's timeline line move to 60 / 70 / 84 %, so that the line stays green beside the released v2.1 card and turns amber at "Next" (the dots of v2.1, Next, Later and Ideas sit at about 35, 70, 84 and 93 % of the line, at 1280 and at 375 px). Move them again when a release is added.
- Inside the switch is unchanged.

### 2026-11-26 · Inside the switch for P4sim 2.0

Redraws the queue parts of `/p4sim/inside/` for the event-driven egress of P4sim 2.0 (`doc/event-driven-tm-scheduler.md`, `p4-core-v1model.cc`, `p4-switch-core.cc`, `utils/p4-queue.h` on `main` at `488dd6b`) and removes the version note.

- Chapter 2, step 5: "port 3 free → next" replaces the clock; the steps mention `PipelineDelay` and that the input buffer only holds packets while `SwitchRate` keeps the pipeline busy.
- Chapter 3 (8 steps instead of 7):
  - Host 0 sends at 1 Gbps and port 1 sends at 100 Mbps (as in `p4-priority-queues`), with the classification of `qos.p4`.
  - "Next packet" replaces the scheduler and its clock: port 1 sends one frame at a time (83.36 µs), and when it is free it takes the highest queue whose head is due.
  - The port box shows the frame on the wire, instead of an ns-3 TX queue. Times are in µs on the stage, in ns in the metadata.
  - The queue 3 limit is now 6 000 pps (two frame times).
  - Step 7 mentions `TransferBufferSize`. The new step 8 shows `SwitchRate`: packets wait in the input buffer, in arrival order.
- Live model: `SwitchRate` 0–2000 (0 = no limit) feeds an input buffer of 128 packets. The port sends at the link's data rate, and there is no TX queue any more. The table gets "Dropped: input" and "Input wait". The presets are recomputed, and "Slower pipeline" replaces "Slow link".
- `inside.css`: no clock styles; new styles for the bar of the frame on the wire, the earlier frame (`.qp.f0`) and the input-buffer lane.

### 2026-11-26 · P4sim 2.0

Brings the overview and the roadmap up to [release v2.0.0](https://github.com/RoboNets-Dresden/p4sim/releases/tag/v2.0.0) (2026-11-20) and to `main` at `488dd6b`. The site describes `main`, which is what `git clone` gives; the roadmap says what is released and what is only on `main`.

- Overview:
  - hero facts: ns-3.39 to 3.49 (main), release v2.0.0;
  - features: the pipeline core, the new controller features, a "Timing and queues" card instead of "Switch-level knobs";
  - how it works: event-driven egress; bridge ports and switched-Ethernet ports instead of "Arch 1 (main)" and "Arch 2 (switch_channel)"; `P4SwitchArch` 3 in the table;
  - get started: `install.sh`, Docker and `p4-hello`, as in the p4sim README; no `P4SIM_DIR`, no "Why ns-3.39?" note;
  - workflow: the code tab uses `SwitchedEthernetHelper` as `p4-v1model-ipv4-forwarding` does now; the flow table and `topo.txt` match the files; the attribute table follows the README (new: `PipelineDelay`, `TransferBufferSize`, `EnableVoqFabric`; `SwitchRate` default 0; `BmLogLevel` default `off`; `ChannelType` and `EnableTracing` deprecated);
  - examples: all 27, with their self-checks;
  - testing: 20 suites, grouped; the STF sample shows mirroring and registers; the scope list follows the README's known limitations;
  - roadmap cards: v1.0, v2.0, Next (on `main`), Later;
  - people: GSoC 2025 and 2026 and the contributors of the release notes; the GSoC 2025 link points to `program/2025/README.md` (the old `2025/ideas_list.md` gave 404);
  - footer (all pages): some files are under GPL-2.0-only.
- Roadmap: v1.1 and v1.2 are gone (their content shipped in 2.0, or is on `main`). v2.0 is released; "Next" lists what `main` has since v2.0.0; "Later" and "Ideas" come from `doc/TODO.md` and open pull request #102.
- Inside the switch: chapter 1 calls its ports bridge ports. A version note said that chapters 2 and 3 showed the 1.x scheduler, until the entry above redrew them.
- The architecture figure is unchanged. It still names the branches `main` and `switch_channel`; the caption says so. p4sim pull request #85 redraws it.
- `style.css`: `.split > * { min-width: 0; }`. The STF code block in "Testing" made the overview about 20 px wider than a 375 px phone screen (before this change too); now it scrolls inside its box.

### 2026-11-16 · "Inside the switch" page

[PR #2](https://github.com/Mingyumaz/Mingyumaz.github.io/pull/2), commit `b2814a7`, merged as `9ab95e2`.

- New page `/p4sim/inside/` with four animated, step-by-step walkthroughs, drawn from the P4sim design figures and checked against the p4sim code:
  1. **The switch in ns-3** (5 steps): `P4SwitchNetDevice` with four ports; the controller installs `10.1.1.2 → port 3` through the control-plane interface; a packet from Host 1 is parsed, hits the table and leaves on port 3.
  2. **Through the pipeline** (7 steps): what ns-3 attributes and the P4 program each configure; the input buffer (external and internal queues), parser and PHV, ingress stages, the traffic manager's 8 priority queues and `SwitchRate` clock, egress and deparser; resubmit, recirculate, clone and multicast.
  3. **Queues and scheduling** (7 steps, based on `p4-queue-test` and `qos.p4`):
     - priority p goes to queue p;
     - one packet leaves per 1 / `SwitchRate` tick, from the highest queue whose head is due;
     - strict priority starves the lower queues;
     - per-queue rate limits let them through;
     - a full queue drops new packets (tail drop);
     - the switch writes `enq_*`/`deq_*` queueing metadata;
     - after the switch come the port's ns-3 TX queue and the link.

     Below it, a **live queue model** with sliders, queue bars, a throughput chart, a per-flow table and four preset scenarios.
  4. **Custom headers** (5 steps): `CustomHeader` with `LAYER_3` and `ADD_BEFORE` or `ADD_AFTER`; `CustomP2PNetDevice` inserts it and rewrites the type field to `0xDC`; the `basic_tunnel` parser reads it; the receiver removes it. A toggle switches between "before IPv4" and "after IPv4".
- Overview page: a "More detail" card under the hero figure, a link at the end of "How it works", and "Inside" in the navigation. The roadmap navigation gets "Inside" too.
- Roadmap v1.1: "priority queues, resubmit and recirculate done; clone and digest in progress" (after p4sim #39).

### 2026-11-13 · One repository, published by GitHub Pages Actions

[PR #1](https://github.com/Mingyumaz/Mingyumaz.github.io/pull/1), commits `f094478`, `d623823` and `1d67d4f`.

- The Hexo source moved from `Mingyumaz/Hexo-Blog` into this repository, keeping its history. The generated files that used to be pushed here were removed. `Mingyumaz/Hexo-Blog` was deleted on 2026-12-03: its whole history, up to `8d98418`, is in this repository's `main`, and GitHub can restore the repository for 90 days after the deletion.
- The site is now built and deployed by `pages.yml`: Node 24, `npm ci`, `npx hexo generate`, then `upload-pages-artifact` and `deploy-pages`. It needs no personal access token. Repository setting: Settings → Pages → Source = **GitHub Actions**.
- Hexo 8.1.1 → 8.1.2 (Dependabot, `8d98418`).

### 2026-11-13 · Roadmap page

Commit `a394cb8`.

- `/p4sim/roadmap/`: a release timeline with these releases:
  - **v1.0**: released June 2025.
  - **v1.1**: stability and control plane, mostly on `main`.
  - **v1.2**: ns-3.49 with C++23.
  - **v2.0**: switch-centric architecture with a traffic manager.
  - **Later**: ideas.

  Each release has a status badge (Released, In progress, Planned, Ideas).

### 2026-11-13 · Overview page

Commit `f437250`.

- `/p4sim/`: hero with the architecture figure, then these sections:
  - features (`#features`);
  - how it works (`#how`);
  - getting started (`#start`);
  - from a P4 program to a simulation (`#workflow`);
  - the examples (`#examples`);
  - test suites (`#testing`);
  - roadmap summary (`#roadmap`);
  - publications and citation (`#papers`);
  - people (`#people`).
- Light and dark themes (toggle stored in `localStorage` as `p4sim-theme`), plus a "P4sim" entry in the blog's navigation bar (`themes/fluid/_config.yml`).

## Files

```
source/p4sim/
├── index.html            overview page
├── roadmap/index.html    roadmap page
├── inside/index.html     "Inside the switch": SVG stages, step texts, live queue model markup
├── tools/index.html      p4sim-tools: hero, the walkthrough of one scenario, keys, how to run it
└── assets/
    ├── style.css         shared design tokens (light/dark), layout and components of all pages
    ├── main.js           theme toggle, copy buttons on code blocks, tabs
    ├── motion.css        Overview only: the hero, the isometric board, its controls and --b-* colour tokens
    ├── pipeline.js       Overview only: the packet walkthrough in the hero (see Motion)
    ├── inside.css        stage, player controls, chapter-specific marks, queue model
    ├── inside.js         step player engine, the five chapters, the queue model (strict priority or PIFO)
    ├── tools.css         Tools only: the walkthrough (file, network, panels, controls) and --t-* colour tokens
    ├── tools.js          Tools only: the step player of the walkthrough
    ├── tools-run.js      Tools only: the replay data, written by bin/p4sim-tools-run.py; do not edit
    ├── p4sim-architecture.drawio.svg   architecture figure on the overview, a copy of P4sim's
    ├── p4sim-architecture.png          PNG export of it, for og:image
    └── favicon.svg
```

Related configuration:

- `_config.yml`: `exclude: source/`. Jekyll does not read these files.
- `bin/build.sh`: builds the personal pages with Jekyll, then copies `source/p4sim/` (and the two other static folders) into `_site/`, byte for byte.
- `bin/p4sim-tools-run.py`: writes the replay data of the Tools page from a run of p4sim-tools (see How the Tools page works). The build does not run it.
- `_pages/more.md`, `_projects/p4sim.md`: the links from the personal pages to `/p4sim/`.
- `.github/workflows/pages.yml`: build, check and deploy.
- `.github/dependabot.yml`: updates of the Ruby gems and the GitHub Actions.

## Development workflow

### 1. Branch

Work on a branch from an up-to-date `main`, and open a pull request for every change.

```bash
git fetch origin
git switch -c <topic> origin/main
```

### 2. Edit

The pages are plain HTML, CSS and JavaScript: no build step, framework or external script. Keep it that way:

- **Theme**: use the CSS variables of `style.css`, which define both the light and the dark theme. The animation stages are dark in both themes.
- **Language**: page text is English and short. Each claim about P4sim needs a source in the p4sim code or docs (see [Facts to keep in sync](#facts-to-keep-in-sync-with-p4sim)).
- **Navigation**: each page has its own copy of the top navigation and the footer. A new page needs a link in the `topnav` of every page.
- **Asset versions**: every page loads its CSS and JavaScript as `assets/<file>?v=<version>`, one value on all pages. When a CSS or JavaScript file in `assets/` changes, give every page a new value: the date of the change (`20261217`), and on the same day a letter after it (`20261217b`, then `20261217c`). Put the new value in place of VERSION and run `sed -i -E 's@((href|src)="(\.\./)?assets/[^"?]+\.(css|js)\?v=)[0-9]{8}[a-z]?"@\1VERSION"@g' source/p4sim/index.html source/p4sim/*/index.html`. A browser may reuse a cached file for up to 10 minutes (`max-age=600`); once the new page arrives, the new value gives its CSS and JavaScript new cache keys. Images are not versioned: a changed image needs a new file name to show at once.

### 3. Preview locally

Serve the source folder directly, which is the fastest way to preview:

```bash
python3 -m http.server 8417 --directory source
```

Then open <http://localhost:8417/p4sim/>, `/p4sim/inside/`, `/p4sim/roadmap/` or `/p4sim/tools/`. To preview the whole site, build it (step 4) and serve `_site` the same way.

Check each change in these conditions:

- the light and the dark theme;
- a 375 px wide window: no page-level horizontal scroll, and the stages scroll sideways;
- `prefers-reduced-motion`: steps appear without animation and nothing autoplays;
- the browser console: no errors.

### 4. Check the build

Check the JavaScript, then build the whole site. The build needs Ruby 3.3 with the gems of `Gemfile.lock`; the Docker image of al-folio has them:

```bash
node --check source/p4sim/assets/inside.js
docker run --rm -v "$PWD":/srv/jekyll -w /srv/jekyll --entrypoint bash amirpourmand/al-folio:latest \
  -c "bundle check || bundle install; bash bin/build.sh"
```

Every file in `source/p4sim/` must come out unchanged in `_site/p4sim/` (the workflow runs the same check):

```bash
diff -r source/p4sim _site/p4sim && echo same
```

`_site/` and the Jekyll caches are ignored by git; never commit them.

### 5. Commit

- Write commit messages in English, with an imperative subject (for example "Add …", "Fix …") and a body that says what changed and why.
- Stage files by name, for example `git add source/p4sim/...`. The repository root on the main development machine has untracked scratch files (diffs, PR drafts), so do not use `git add -A` or `git add .`.
- The Windows checkout uses CRLF line endings (`core.autocrlf`). Git's "LF will be replaced by CRLF" warnings are expected; the repository stores LF.

### 6. Pull request and review

- Push the branch (SSH remote `git@github.com:Mingyumaz/Mingyumaz.github.io.git`) and open a pull request to `main`. In the description, list the visible changes and how they were tested.
- Website pull requests need **one review** by the maintainer. Pull requests to the P4sim code itself need two.
- A pull request runs the build job of the Pages workflow (build and `diff -r` check, no deploy).

### 7. Merge, deploy, verify

1. Merging into `main` starts **Deploy site to GitHub Pages** (Actions tab, about 40 s).
2. When the run is green, check that the live files match `main`:

   ```bash
   for p in p4sim/ p4sim/inside/ p4sim/roadmap/ p4sim/tools/; do
     curl -s "https://mingyumaz.github.io/$p" | cmp -s - <(git show "origin/main:source/${p}index.html") \
       && echo "same $p" || echo "DIFF $p"
   done
   ```

3. With `max-age=600` a browser may reuse a cached page for up to 10 minutes: reload with Ctrl+F5 if the old page still shows. Once the new page arrives, the new `?v=` of its asset links (see [2. Edit](#2-edit)) gives its CSS and JavaScript new cache keys.

If a deploy fails, open the run in the Actions tab. A failed `bundle install` usually means `Gemfile.lock` does not match `Gemfile`. The deploy job also needs Settings → Pages → Source to be **GitHub Actions**.

## Motion

Only the Overview loads `assets/motion.css` and `assets/pipeline.js`. The schematic in `index.html` illustrates a V1model path. Its 1.4 s setup, 9.65 s packet cycle and 1.7 s maximum inspection are presentation timings, not simulation measurements. The control pulse runs once at startup and again on replay. The controller can be inspected separately. Eth, IPv4 and Payload are one illustrative example. The port, queue and table symbols show a forwarding sequence, not live simulator state or a count of physical components.

Hover or focus to preview a stage. Click, tap, Enter or Space pins it. Select it again, press Escape or use the play control to return to the timeline. Pause holds the current frame. The animation clock stops when the diagram leaves the viewport, when the document is hidden or when reduced motion is requested. In reduced motion mode the controls are hidden and selection changes are immediate. With no script the diagram stays readable and static.

**Layout:**
- The hero uses the `.wrap` width of every other section (1120 px), so its text lines up with the topbar and the sections below.
- Do not widen `.hero-grid` or `.topbar-inner` on one page only.
- `motion.css` lists the base rules first, then the media queries from wide to narrow, then the motion rules.

**Colours:**
- The board is dark in both themes, like the stages of Inside the switch.
- The colours that carry meaning are the `--b-*` tokens on `.bench` in `motion.css`:
  - stages: `--b-mint` (Parser, Deparser), `--b-sky` (Ingress, Egress), `--b-amber` (Queues), `--b-violet` (the control plane);
  - header fields: `--b-lilac` (Eth), `--b-sky` (IPv4), `--b-mint` (payload);
  - the readout and the text on the board: `--b-ink`, `--b-ink-2`, `--b-panel`, `--b-panel-2`, `--b-edge`.
- Use these tokens for anything new that stands for a stage or a field.
- The shading in the SVG's `<defs>` (board, sockets, dies, ports, hosts) and the readout's fills are fixed artwork colours.
- Hero elements outside the board use the page tokens (`--accent`, `--violet`, `--muted` …).

For another stage, add a labelled SVG group with class `part chip` and a unique `data-part`. The two axes of the SVG projection are (1, -0.5) and (1, 0.5). Paint the sockets first, then the chips in reverse order for correct occlusion. JavaScript restores forward order for the stage buttons. Update `stages`, the absolute projected destinations in `steps`, and the manual inspection position. Extend `glyph` and the matching detail group. Test keyboard order, focus, touch, static rendering and both themes. Do not copy illustrative timings into the Inside player.

## How the "Inside the switch" page works

### Markup

Each chapter is a `section.chapter` with a player:

```html
<div class="player" data-player="queues">
  <div class="player-stage">
    <div class="stage wide"><svg viewBox="…">…</svg></div>
    <div class="stage-caption" aria-live="polite"></div>
    <div class="controls"></div>
  </div>
  <ol class="steps">
    <li class="step-item">
      <button type="button" class="step-title"><span class="n">01</span>Title</button>
      <p>Text …</p>
    </li>
    …
  </ol>
</div>
```

Without JavaScript the step list is shown under the figure. With JavaScript the list is hidden, and the active step's title and text are copied into `.stage-caption`. SVG ids carry a prefix per chapter: `s1-` for the switch (chapter 1), `s2-` for the pipeline (2), `q-` for queues (3), `p-` for the PIFO (4), `tr-` for the tree of PIFOs (4, tab A), `hv-` for tree vs one PIFO (4, tab B), `sh-` for shaping (4, tab C), `ap-` for SP-PIFO and AIFO (4, tab D) and `s3-` for custom headers (5).

Chapter 4's tabs: `.sched-tabs` holds a `button[role="tab"]` per walkthrough, whose `aria-controls` names its `div.sched-panel[role="tabpanel"]`; each panel holds an `h4.sched-title` (shown without JavaScript only) and a player. To add a tab, add both and keep the ids in step.

### The player engine (`inside.js`)

- `defs` maps each `data-player` value to a chapter definition `{ reset(c), steps: [{ run(c), after(c) }] }`.
- `run(c)` animates a step. `after(c)` sets the step's end state at once. Jumping to step *i* resets the stage, replays `after()` of steps 0 to *i*−1, then runs step *i*. The queue, PIFO and PIFO-tree walkthroughs are deterministic, so their `after` is their `run` executed instantly; like the queue chapter, the PIFO walkthroughs keep their state (the PIFOs, the finish times, the virtual times, the counts) in the player's `state`, which their `reset` fills again.
- The context `c` provides these helpers:
  - `wait`, `tween`: timing; both can be aborted;
  - `add`, `rm`, `show`, `hide`: state classes;
  - `text`: changes a text, and the original comes back on reset;
  - `place`, `move`: move along an SVG path;
  - `follow`: keeps a moving packet in view on phones;
  - `spread`: the "parsed" effect.
- The state classes listed in `STATE_CLASSES` are cleared on every reset. Add new ones there.
- A chapter starts playing from its current step when 35 % of its stage comes into view, or, when the page loads or its tab is shown, when any of it is in view (the observer's first report); steps advance after 1.4 s, and 3.2 s after the last one it starts again. A click on a step, a progress bar or the previous and next buttons stops autoplay; Play starts it again. A tab that hides a player calls `suspend()` (the step stops, the observer lets go of the stage), and showing it calls `resume()` (the stage is observed again).
- Walkthroughs that step frame time by frame time (chapter 4, tabs B to D) share `mkEl` (a packet or a reference), `Lane` with `lnInsert`, `lnEnter`, `lnAppear` and `lnSlide` (a PIFO by rank, or a FIFO, drawn as a lane with its head at the right), `popOut`, `Ribbon` and `rbPush` (what a port sent, newest at the right) and `setShares` (each `.bar` right after its `.bar-bg`).
- With reduced motion, steps render instantly and nothing autoplays (autoplay follows the setting at load).

**To add a step**, add an `li.step-item` and a matching entry in `steps`; the two lists must have the same length. **To add a chapter**, add the section and its `data-player`, an entry in `defs`, a link in the hero's `.chapter-links`, and use an unused id prefix.

### The live queue model (chapter 3)

`initSandbox()` in `inside.js` is a small discrete-event simulation of one output port. It follows the same rules as `P4SwitchCore::StartIngress()`, `P4CoreV1model` and `NSQueueingLogicPriRL` (`utils/p4-queue.h`):

- Flow f (UDP ports 2000, 3000, 4000) sends constant-rate 1000-byte payloads and uses queue f.
- With `SwitchRate` 0 the pipeline takes every packet at once. With a rate R, an idle pipeline takes a packet at once and is then busy for 1 / R. Packets that arrive meanwhile wait in the input buffer (FIFO, 128 packets, as `InputBufferSizeLow`) and are dropped when it is full.
- Each output queue holds `QueueBufferSize` packets; a packet arriving at a full queue is dropped.
- A packet's due time is max(arrival, the queue's previous due time + 1 / queue rate). Queues have no rate by default; the model can limit queue 3, which corresponds to `set_queue_rate` or `SetEgressPriorityQueueRate`.
- Port 1 sends one 1042-byte frame at a time (1000-byte payload plus UDP, IPv4 and Ethernet headers) at the chosen DataRate. When it is free, it takes the head of the highest queue (7 → 0) that is due, or waits for the earliest due time. There is no queue after the port (`TransferBufferSize` 0).
- The model is drawn with `requestAnimationFrame` at 1 simulated second per real second, and pauses when it is off screen.

With `QueueScheduler` set to "PIFO" the port has one PIFO instead of the eight queues, as `ns3::P4PifoScheduler` (`doc/switch.md`, PIFOs) with the program of `p4-pifo-stfq` and equal weights:

- The ingress gives a packet of flow f the rank max(V, F[f]) and sets F[f] to rank + 1 (start-time fair queueing for packets of one size, `examples/p4src/stfq/stfq.p4`). V is the rank of the packet that left last.
- A packet that would start more than `AHEAD` (30 packets) after V is dropped by the ingress, and F[f] stays. This is the role of `MAX_AHEAD` in `stfq.p4`, 30 000 in bytes × cost, which is about 14 packets of a weight-1 flow in `p4-pifo-stfq` (cost 2, 1042-byte frames). Without it, the dropped packets of a flow would move its finish time and the flow would lose its share.
- The PIFO holds `QueueBufferSize` packets (the capacity slider) for the whole port. A full PIFO drops the packet with the largest rank (`DropPolicy` `LargestRank`): the arriving one if its rank is not smaller, else the last one in the PIFO. Equal ranks leave in the order they came.
- The port takes the packet with the smallest rank when it is free. The queue-3 limit does not apply and is disabled. Changing the scheduler starts the model again with empty queues.
- The table's "Dropped: queue" becomes "Dropped: rank" and counts both kinds of drop; the lanes show the whole PIFO and each flow's packets in it.

Expected results of the presets, useful as a regression check after edits. Measured in the built-in browser after 12–14 s; the default link is 10 Mbps, about 1200 pps:

| Preset | Settings | Delivered pps (flow 1 / 2 / 3) | Notes |
|---|---|---|---|
| Default: queue 1 starves | 300 / 600 / 700 pps, `SwitchRate` 0, capacity 128 | 0 / 499 / 700 | queues 1 and 2 full; flow 2 waits about 255 ms |
| Rate-limit queue 3 | as default, queue 3 limited to 250 pps | 300 / 600 / 250 | queue 3 overflows and waits about 510 ms; the others below 1 ms |
| Light load | 200 / 250 / 300 pps | 200 / 250 / 300 | queue delays below 0.5 ms |
| Slower pipeline | as default, `SwitchRate` 1000 | 200 / 300 / 500 | the input buffer is full, waits about 128 ms and drops from every flow; the split follows the arrival times of the constant-rate flows, not the priorities; the output queues stay empty |
| Fair queueing (PIFO) | as default, `QueueScheduler` PIFO | 300 / 450 / 450 | measured 2026-12-07: flow 1 sends less than its share and waits about 0.9 ms; flows 2 and 3 split the rest, keep 30 packets each in the PIFO (60 of 128) and wait about 66 ms; their extra packets (150 and 250 per second) are dropped by the ingress (`AHEAD`), so the PIFO never fills |

### Colours

- Stage tokens (`--s-*`) are defined on `.stage, .sb-panel` in `inside.css`.
- The three flows of chapter 3 use `--f1` `#3b82f6`, `--f2` `#d97706` and `--f3` `#0d9488`. This set passed a colour-blindness separation and contrast check on the dark stage (`#0a1018`) and on both page surfaces (`#ffffff`, `#121a23`). Keep this order. Chapter 4 uses the same colours for its three flows, and its tree of PIFOs for A1, A2 and B1; there a reference has a dashed outline in the colour of the child it names (violet for class `a`). Flow packets also carry their number (in chapter 4 their rank, with the flow as a small `f1` tag above), so their identity never depends on colour alone.
- Red (`--s-red`, `#ef4444`) means drops and waiting, and nothing else.

## How the Tools page works

### Markup

- `div.tl-player[data-tools-player]` holds the file (`.tl-file`, a `pre` with one `span.yl` per line) and the stage (`.tl-stage`: `svg.tl-net`, the readout, five `.tl-panels` with `data-panel` 1 to 5), then the controls (five step buttons and play/pause).
- Two regions of the HTML are generated; do not edit them by hand: `<!-- generated: scenario -->` (the lines of the YAML, each with `data-step`, the step whose keys it holds) and `<!-- generated: network -->` (the links, switches and hosts of the SVG, from `network.json`). The lines of the YAML have no newline between them: each `span.yl` is a block, and a newline in the `pre` would add an empty line.
- Elements with `data-fill` and `data-count` get their text from the data.
- Without JavaScript, the `noscript` style shows all panels, and the page reads as text.

### The player (`tools.js`)

- `STEPS` has a duration and a `draw(ms)` for each step. `enter(s)` clears the stage, shows the panel and highlights the lines of the step; `draw` draws the state at a time in the step, so any step can start at any point.
- It plays only while the stage is on screen (`IntersectionObserver`, 35 %) and the tab is visible; it holds 1.8 s at the end of a step. A step button jumps to its step; when paused, or with reduced motion, it draws the end of the step. With reduced motion there is no play button.
- Traffic: each frame is 2 ms of the run (46 ms on screen). A link takes the colour of the most packets that waited at its ports in that frame (`--t-q1` 2 to 9 packets, `--t-q2` 10 to 29, `--t-q3` 30 to 59, `--t-q4` 60 and more; the legend in the panel says the same); each active flow has three dots on its path.

### The data (`bin/p4sim-tools-run.py`)

Run the example in a container of P4sim with p4sim-tools (see the p4sim-tools tutorial), copy its results folder out, and keep what the runner printed:

```bash
python3 contrib/p4sim-tools/python/p4sim_scenario.py run --no-build --out /tmp/site-run \
    contrib/p4sim-tools/examples/scenarios/fat-tree-web-search.yaml > /tmp/site-run.log 2>&1
# outside the container
docker cp <container>:/tmp/site-run run && docker cp <container>:/tmp/site-run.log run.log
bin/p4sim-tools-run.py run run.log
```

- The script reads `network.json`, `tables/`, `fct.csv`, `flows.csv`, `queue_depth.csv`, `int.csv`, `counters.csv`, `run.json` and `scenario.yaml`. It routes each flow as the switches do (longest prefix, then ECMP with CRC-16/ARC over the five-tuple and the entries of `ecmp_nhop`) and checks the path of the INT probe against that.
- It writes `assets/tools-run.js` and the two generated regions. Commit them together.
- Run it again when the example, the routes of p4sim-tools or the format of its results change.

### Colours

- Tokens `--t-*` on `.tl-player` in `tools.css`: the switch tiers core `#bf9aff`, aggregation `#69b7ff`, edge `#5fe0cc` (the colours of the Overview board), queues `--t-q1` to `--t-q4` from amber to red. The stage is dark in both themes.
- Red is for the longest queues only, as on the other pages.

## Facts to keep in sync with P4sim

The pages state these facts. When P4sim changes, check them and update the pages and this list.

Overview and roadmap (checked against v3.0.0, `da31e57`):

| Fact on the site | Source in p4sim |
|---|---|
| Latest release v3.0.0; its highlights, fixes, changed behaviour; 24 suites with 387 cases (2.4: 374), 25 with Unison (408) or MPI (399); 43 examples (2.4: 42), plus `p4-multithread` and `p4-mpi` | GitHub release v3.0.0 (published 2026-12-18) |
| Release v2.4.0 and its highlights, fixes, changed behaviour; 24 suites with 374 cases (2.3: 310), 25 with Unison (395) or MPI (386); 42 examples, plus `p4-multithread` and `p4-mpi` | GitHub release v2.4.0 (published 2026-12-13) |
| Release v2.3.0 and its highlights, fixes, changed behaviour; 24 suites with 310 cases (2.2: 271), 42 examples (2.2: 40) | GitHub release v2.3.0 (published 2026-12-06) |
| Release v2.2.0 and its highlights, fixes, changed behaviour; 24 suites with 271 cases (2.1: 21 with 167), 40 examples (2.1: 32) | GitHub release v2.2.0 (published 2026-12-03) |
| Release v2.1.0 and its highlights, fixes, changed interface; 154 of p4c's 221 BMv2 STF programs match BMv2 | GitHub release v2.1.0 (published 2026-11-28) |
| Release v2.0.0 and its highlights, breaking changes, 18 suites (1.0: 6), 23 examples | GitHub release v2.0.0 |
| ns-3.39 to ns-3.49, tested with ns-3.39, ns-3.49, Unison for ns-3 3.39 and 3.46.1 and BMv2 1.15.9; CI with ns-3.39, ns-3.49, ns-3.49 with MPI and Unison for ns-3 3.39 and 3.46.1, each running its suites and examples | `README.md` (Installation), `.github/workflows/docker.yml`, release v3.0.0 |
| `./ns3 build` compiles the P4 programs in `scratch/`; get started step 4 works in `scratch/my-switch/` | `doc/getting-started.md` (2, 3), release v2.3.0 |
| Installation: `install.sh` (about 6 minutes on 16 cores), Docker, step by step, VM; no `P4SIM_DIR` | `README.md`, `doc/installation.md` |
| Two kinds of port: switched-Ethernet ports recommended and closer to a real port; bridge ports connect most easily to other ns-3 modules | `README.md` (Architectural Overview, Switch ports) |
| Architecture figure: `assets/p4sim-architecture.drawio.svg` is a byte-for-byte copy of P4sim's; the PNG is its draw.io export (`draw.io --export --format png --scale 2 --border 10`, 2408 × 1482) | `doc/figures/p4sim-architecture.drawio.svg` |
| PSA and PNA externs `Counter`, `Meter`, `Hash`, `InternetChecksum`, `Random`; `P4Controller` on V1model, PSA and PNA; random numbers and meters on the ns-3 seed and clock; V1model direct meters on simulation time with the BMv2 that `install.sh` and the `Dockerfile` build, on the wall clock otherwise | `README.md` (Key Features, Known Limitations), releases v2.1.0 and v2.3.0 |
| Attributes and defaults: `SwitchRate` 0, `PipelineDelay` 0, `TransferBufferSize` 0, buffers 128, `BmLogLevel` `off`, `ThriftPort` 0, `FlowTableLoader` `Auto`, `StartThriftServer` false, `QueueScheduler` `ns3::P4StrictPriorityScheduler`, `TargetProfile` empty, `DropPort` 511 (V1model and the pipeline core), `ThriftAddress` empty (all addresses), `ClassOfServiceQueues` false (PSA); `TransferBufferSize` also with `EnableVoqFabric` | `model/p4-switch-net-device.cc`, `README.md` (Switch Parameters), `doc/switch.md` |
| Queue traces `QueueEnqueue`, `QueueDequeue`, `QueueDrop` of `P4SwitchNetDevice`: V1model and PSA with every scheduler but `EnableVoqFabric`, and PNA; port backlog and time in the queues; no cost without a sink | `doc/switch.md` (Queue traces), release v3.0.0 |
| A mirroring session can send its clones to a port and a multicast group at once (`AddMirroringSession(session, port, group)`) | `doc/switch.md`, release v2.3.0 |
| The switch runs the flow-table file in the process; a file with a command that only the CLI knows goes to the CLI; the Thrift server starts with `StartThriftServer` or a CLI | `README.md` (Architectural Overview, Switch Parameters, Known Limitations), release v2.2.0 |
| Queue schedulers: strict priority (default), PIFO, PIFO tree with shaping and a token bucket and backlog limit per node, also from the flow table (`set_node_rate`, `set_node_limit`); V1model and PSA, not with `EnableVoqFabric` | `README.md` (Switch Parameters), `doc/switch.md` (Queue schedulers), releases v2.2.0 (Known limitations) and v2.4.0 |
| Parallel runs, opt-in: `P4MtpHelper` with Unison for ns-3 (`--enable-mtp`), `P4MpiHelper` with MPI (`--enable-mpi`); both split at switch ports on links with a delay of at least `minLookahead`, Unison also switched-Ethernet links (`P2P_AND_ETHERNET_LINKS`); on a k=8 fat tree on eight cores 6.80 times as fast with 8 threads, 4.30 with 4 MPI ranks, 7.07 with every link switched Ethernet; limits: no hybrid simulator, a change from another Unison system uses the switch's last clock sample, 2000-byte MPI messages, no P4 core for a switch of another rank, `P4Controller` local only, `Partition()` balances switches | `doc/parallel.md`, `doc/performance.md` (Parallel runs), `README.md` (Known Limitations), `doc/examples.md`, releases v2.4.0 and v3.0.0 |
| Without congestion, a parallel run gives the same packets at the same times as the default simulator; under congestion, events in the same nanosecond can run in another order, so runs can differ by a few nanoseconds, MPI runs also from one another | `doc/parallel.md` (Same results as the default simulator), release v3.0.0 (Known limitations) |
| Debugging in simulated time: a breakpoint stops the whole network; `P4Controller` prints the tables, counters, registers and meters of a switch (`ViewP4SwitchFlowTableInfo()`); `BmLogLevel` `trace` | `README.md` (Key Features, Switch Parameters), `model/p4-controller.h` |
| Each switch has a Thrift server of its own, which stops with the switch; a stuck client holds up its own switch only | release v2.4.0, `README.md` (Known Limitations) |
| Target profiles `tofino-like` and `cut-through-reference`, learning tables; cut-through only with V1model, switched-Ethernet ports and no buffer | `doc/latency-model.md`, `README.md` (Switch Parameters, Known Limitations) |
| Speed: a k=16 fat tree (320 switches, 1024 hosts) starts in 3.9 s instead of 228 s; the BMv2 log patch makes runs 1.4 to 1.7 times as fast, the field fast path fat trees another 1.3 times; `NS3_PROFILE=release`; P4sim raises the open-file limit, so fat trees with k=20 (500 switches) run | `doc/performance.md`, releases v2.2.0 and v2.3.0, `README.md` (Known Limitations) |
| `P4SwitchArch` 0–3; the pipeline core has no output queue and replicates as V1model (multicast, clones, resubmit, recirculation); at most 4096 passes at one point in time | `README.md` (Supported P4 Architectures, Known Limitations), `doc/switch.md` |
| 43 examples and their descriptions, plus `p4-multithread` (Unison) and `p4-mpi` (MPI); ten follow the p4lang tutorials | `doc/examples.md`, `doc/tutorials.md`, `test/examples-to-run.py` |
| 24 test suites with 387 cases (25 with Unison or MPI) and what they check | `test/Readme.md`, release v3.0.0 |
| Roadmap: the released cards follow the GitHub releases; the pages describe the latest release, so there is no "Next" card; "Later" and "Ideas" | GitHub releases, `doc/TODO.md` |

Inside the switch (chapters 2 and 3 checked against `main` at `488dd6b`, chapters 1 and 5 against `4f43a3f`; the rows on the default queues and the flow-table file against v2.2.0; chapter 4 and the 2.3 additions to chapters 1 to 3 against v2.3.0, `f8bd16f`; chapter 5 and the PIFO-tree step of chapter 4 against v2.4.0, `f68967e`; chapter 4's tabs B to D against `main` at `e0343ed`):

| Fact on the site | Source in p4sim |
|---|---|
| 8 priority queues per port by default; priority p → queue p; the highest index is served first; a full queue drops the new packet | `utils/p4-queue-scheduler.cc` (`P4StrictPriorityScheduler::Enqueue`), `utils/p4-queue.h` (`push_front`, `pop_back_for_port`) |
| `QueueScheduler` can put a PIFO or a PIFO tree in place of the priority queues (V1model, PSA) | `doc/switch.md` (Queue schedulers) |
| Switched-Ethernet ports are part of the switch, each a full-duplex `SwitchedEthernetChannel`, and the switch puts each frame on the wire; bridge ports (CSMA, P4 point-to-point) connect most easily to other ns-3 modules | `README.md` (Architectural Overview) |
| `digest()` reports fields to the control plane; the digest callback of `P4Controller` fills the tables (`p4-l2-learning`); `LearningTable` fills a table inside the switch, with capacity and aging | `doc/examples.md`, `examples/p4-l2-learning.cc`, `README.md` (Switch Parameters), `doc/latency-model.md` |
| `mark_to_drop()` sends to `DropPort` (511 by default); the pipeline core replicates as V1model since 2.3; a packet and its copies go back into the pipeline at most 4096 times at one point in time, further copies are dropped with a warning | `doc/switch.md`, `README.md` (Known Limitations), release v2.3.0 |
| `ns3::P4PifoScheduler`: one PIFO per port; the program writes the rank into user metadata (`RankField`, default `rank`), read when the packet enters the queue; smallest rank first, equal ranks in arrival order; `QueueBufferSize` packets for the whole port; `DropPolicy` `LargestRank` (default) or `Arriving`; one rank for all is a FIFO, rank 7 − priority is strict priority | `doc/switch.md` (PIFOs) |
| STFQ ranks: S = max(V, the flow's finish time), finish = S + length × cost, rank = S; V = the rank of the packet that left last; `MAX_AHEAD` 30000 | `examples/p4src/stfq/stfq.p4` |
| `p4-pifo-stfq` shares 100 Mbps 25:25:50 % with weights 1:1:2, one FIFO about a third each; `p4-pifo-hpfq` and `p4-pifo-shaping` use PIFO trees, `p4-pifo-minrate` minimum rates with one PIFO | `doc/examples.md` |
| `ns3::P4PifoTreeScheduler`: a tree of PIFOs per port (`Tree=root(a(a1,a2),b)`), a leaf and a rank per level from the program, a token bucket per node (`NodeRates=a:30Mbps`) | `doc/switch.md` (PIFO trees) |
| The switch runs the flow-table file at start-up as the runtime CLI would | `README.md` (Architectural Overview) |
| A port takes its next packet when it has sent its frame (`PortTxComplete`), from the highest queue whose head is due; the egress runs then; each port has its own state | `doc/event-driven-tm-scheduler.md`, `p4-core-v1model.cc` |
| Queues have no rate unless one is set (`set_queue_rate`, `SetEgressPriorityQueueRate`); send = max(now, previous send + 1 / rate) | `utils/p4-queue.h`, `doc/switch.md` |
| `SwitchRate` (default 0 = no limit) limits the whole pipeline: an idle pipeline takes a packet at once, a busy one after 1 / R; packets wait in the input buffer and are dropped when it is full | `P4SwitchCore::StartIngress()`, `ServeIngress()`, `doc/switch.md` |
| `PipelineDelay` delays a packet once before the queues; `TransferBufferSize` (default 0) is a FIFO after the egress | `doc/switch.md`, `doc/event-driven-tm-scheduler.md` |
| Defaults: `QueueBufferSize`, `InputBufferSizeLow` and `InputBufferSizeHigh` all 128 | `model/p4-switch-net-device.cc` attributes |
| Queueing metadata `enq_timestamp`, `enq_qdepth`, `deq_timedelta`, `deq_qdepth` (own queue, after the dequeue), `qid`; times in **nanoseconds** | `P4SwitchCore::GetTimeStamp()`, `p4-core-v1model.cc` |
| `qos.p4` (`p4-queue-test`): UDP ports 2000/3000/4000 → priority 1/2/3 | `examples/p4src/qos/flowtable_0.txt` |
| A 1042-byte frame takes 83.36 µs at 100 Mbps; `p4-priority-queues` uses 1 Gbps host links and a 100 Mbps bottleneck | `doc/switch.md` (Timing on the wire), `examples/p4-priority-queues.cc` |
| Custom headers: protocol number `0xDC`; `ADD_BEFORE`, `REPLACE`, `ADD_AFTER` on layers 2 to 4; the field in front holds 0xDC and the custom header's protocol field the value it displaced; the six ADD placements and layer 2 `REPLACE` make a round trip, the receiver drops layer 3 and 4 `REPLACE`; after IPv4 the IPv4 length counts the custom header; the receiver takes off only the Ethernet and the custom header | `model/custom-header.h`, `model/custom-p2p-net-device.h` (`SetCustomHeader()`, `CheckCustomHeader()`), `model/custom-p2p-net-device.cc`, release v2.4.0 (#170) |
| PIFO-tree buckets from `NodeRates` or the flow-table command `set_node_rate` | `README.md` (Switch Parameters), release v2.4.0 |
| `basic_tunnel` fields `proto_id` and `dst_id` (16 bits each) | `examples/p4-basic-tunnel.cc`, `examples/p4src/basic_tunnel/` |
| `p4-pifo-hpfq`: A1 120, A2 60, B1 80 Mbps into the 100 Mbps port 3 (to Host 3); one PIFO with weights 1:1:2 and the tree `root(a(a1,a2),b)` both 25:25:50 %; without A1 33.3 / 66.7 and 50.0 / 50.0 %; ranks add length × cost (`stfq` 2/2/1, `hpfq` 2 at both levels), `MAX_AHEAD` 30000 | `doc/examples.md`, `examples/p4-pifo-hpfq.cc`, `examples/pifo-example.h`, `examples/p4src/stfq/`, `examples/p4src/hpfq/` |
| `p4-pifo-shaping`: `root(a,b)`, rank0 = class priority (A 0, B 1), rank1 0; port 2 (to Host 2); two flows of 80 Mbps UDP payload (1042-byte frames); 83.0 / 17.0 Mbps of frames without a limit, 30.0 / 70.0 with `NodeRates=a:30Mbps`, 30.0 on the port without B; `NodeLimits=a:32,b:32`; burst `:3000`; a new bucket starts full; `set_node_rate` in a flow table file, `ShapingFields` | `doc/examples.md`, `doc/switch.md` (PIFO trees), `utils/p4-pifo-tree.h` (`SetRate()`), `examples/p4src/shaping/` |
| SP-PIFO: bounds per priority, nondecreasing from priority 7, push-up into the lowest priority whose bound ≤ rank, push-down into priority 7 with all bounds lowered by the difference, counted in `sp_pifo_push_downs`; AIFO: window of 16 ranks (dropped ones too), `AIFO_CAPACITY` 128, k = 1/8, admitted if c < C and (c ≤ C/8 or q ≤ (C − c)/(7C/8)), c = `deq_qdepth` from the egress | `examples/p4src/pifo_approx/sp_pifo.p4`, `aifo.p4` |
| `p4-pifo-las`: mean FCT of short flows FIFO 52.5, SP-PIFO 5.7, AIFO 21.9, PIFO 5.7 ms; long flows AIFO 51.9 against 85.2 Mbps with the PIFO (ns-3.39, default arguments); `p4-pifo-edf`: SP-PIFO misses 7.5 % of the 4 ms class's deadlines, the PIFO 0.7 % | `doc/examples.md` |

Tools (the walkthrough checked against p4sim-tools `main` after the PR that adds `fat-tree-web-search.yaml`, the requirements and the release against 0.1.0):

| Fact on the site | Source in p4sim-tools |
|---|---|
| The walkthrough is one run of `examples/scenarios/fat-tree-web-search.yaml`: the numbers, paths and queues on the page come from its results | `assets/tools-run.js`, `bin/p4sim-tools-run.py` |
| The keys of a scenario and what each card says (topologies line, star, leaf-spine, fat tree; ECMP or single paths; streams with Ethernet, VLAN, IPv4, UDP, VXLAN and custom headers; web search and data mining workloads; INT-MD; checks; sweeps; threads with Unison) | `doc/scenario.md`, `doc/sweep.md` |
| A group of `ecmp_nhop` has 16 entries for each next switch, in an order of each switch; the step Routes shows the 32 entries of edge1 | `doc/scenario.md` (routing), `model/p4-scenario.cc` |
| A failed check exits with 3 | `doc/scenario.md` (expect) |
| P4sim on ns-3.39 to ns-3.49; the records and samples of the queues need P4sim 3.0.0 or later; threads need Unison with `--enable-mtp` | `README.md` (Requirements) |
| Release 0.1.0, tested with P4sim 3.0.0; `version: 0` | `README.md` (Install), `doc/scenario.md`, GitHub release v0.1.0 |
| Docker image build 6 to 30 minutes; `test/ci.sh` builds and runs the tests and examples | `README.md`, `doc/tutorial.md` |

## Open items

- **Old personal access token**: revoke the expired token that `Mingyumaz/Hexo-Blog` used to deploy (GitHub → Settings → Developer settings → Personal access tokens). The repository was deleted on 2026-12-03, and its `GH_TOKEN` and `GH_USERNAME` secrets with it.
- **Optional**: a short explainer video built from the animations (deferred).
- **Questions for the P4sim code** (found while writing the page; they are not website bugs):
  - The `utils/p4-queue.h` comment says priority 0 is the highest, but the code serves 7 first.
  - `P4Controller` offers no queue rate or depth calls.

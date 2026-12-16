#!/usr/bin/env python3
"""Writes the run that the p4sim-tools page replays.

    bin/p4sim-tools-run.py RESULTS LOG

RESULTS is the results folder of a run of p4sim-tools' example
examples/scenarios/fat-tree-web-search.yaml, LOG what the run printed. The script
writes source/p4sim/assets/tools-run.js (the data of the replay) and the two
generated parts of source/p4sim/tools/index.html: the scenario file and the network.
It needs only Python 3.
"""

import csv
import html
import ipaddress
import json
import re
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "source" / "p4sim"
FRAME_NS = 2_000_000  # one frame of the replay: 2 ms of the run
MIN_QUEUE = 2         # the packets waiting at a port that colour its link

# ---------------------------------------------------------------- the network

def layout(network):
    """Nodes [(name, kind, x, y)] of a fat tree with k = 4, and their indexes"""
    nodes = []
    for c in range(4):
        nodes.append((f"core{c + 1}", "core", 207.5 + 120 * c, 46))
    for kind, y in (("agg", 160), ("edge", 262)):
        for p in range(4):
            for a in range(2):
                nodes.append((f"{kind}{2 * p + a + 1}", kind, 80 + 175 * p + 90 * a, y))
    for e in range(8):
        x = 80 + 175 * (e // 2) + 90 * (e % 2)
        for h in range(2):
            nodes.append((f"h{2 * e + h + 1}", "host", x - 22 + 44 * h, 352))
    names = [n["name"] for n in network["switches"]] + [h["name"] for h in network["hosts"]]
    assert sorted(names) == sorted(n[0] for n in nodes), "not the fat tree with k = 4"
    return nodes, {n[0]: i for i, n in enumerate(nodes)}


def links_of(network, index):
    """[(a, b, port at a or None, port at b)], and the link of each (switch, port)"""
    links, at = [], {}
    for link in network["links"]:
        a, b = index[link["from"]], index[link["to"]]
        links.append((a, b, link.get("from_port"), link["to_port"]))
        if "from_port" in link:
            at[(link["from"], link["from_port"])] = len(links) - 1
        at[(link["to"], link["to_port"])] = len(links) - 1
    return links, at

# ---------------------------------------------------------------- the routes

def crc16_arc(data):
    """BMv2's crc16, the hash of ecmp_select"""
    crc = 0
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = (crc >> 1) ^ 0xA001 if crc & 1 else crc >> 1
    return crc


def tables(folder):
    """The routes of each switch: [(network, action, parameters)] and ecmp_nhop"""
    routes, nhops = {}, {}
    for path in sorted((folder / "tables").glob("*.txt")):
        lpm, nhop = [], {}
        for line in path.read_text().splitlines():
            words = line.split()
            if words[:3] == ["table_add", "ipv4_lpm", "forward"]:
                lpm.append((ipaddress.ip_network(words[3]), "port", int(words[7])))
            elif words[:3] == ["table_add", "ipv4_lpm", "ecmp_select"]:
                lpm.append((ipaddress.ip_network(words[3]), "group", (int(words[5]), int(words[6]))))
            elif words[:3] == ["table_add", "ecmp_nhop", "forward"]:
                nhop[(int(words[3]), int(words[4]))] = int(words[8])
        routes[path.stem], nhops[path.stem] = lpm, nhop
    return routes, nhops


def path_of(flow, network, routes, nhops, ends):
    """The nodes a packet of flow (a row of flows.csv) crosses, as the switches route it"""
    dst = ipaddress.ip_address(flow["dst"])
    key = (ipaddress.ip_address(flow["src"]).packed + dst.packed +
           bytes([6 if flow["protocol"] == "tcp" else 17]) +
           int(flow["src_port"]).to_bytes(2, "big") + int(flow["dst_port"]).to_bytes(2, "big"))
    node = next(l["to"] for l in network["links"] if l["from"] == flow["src_host"])
    path = [flow["src_host"], node]
    while node.startswith(("core", "agg", "edge")):
        prefix, kind, value = max((r for r in routes[node] if dst in r[0]),
                                  key=lambda r: r[0].prefixlen)
        port = value if kind == "port" else \
            nhops[node][(value[0], crc16_arc(key) % value[1])]
        node = ends[(node, port)]
        path.append(node)
    return path

# ---------------------------------------------------------------- the results

def rows(folder, name):
    with open(folder / f"{name}.csv", newline="") as f:
        return list(csv.DictReader(f))


def nearest_rank(values, p):
    values = sorted(values)
    return values[max(0, -(-len(values) * p // 100) - 1)]


def scenario_markup(text):
    """The scenario as <pre> lines, each block with the step that explains it"""
    steps = {"topology": 1, "link_defaults": 1, "routing": 2, "tcp": 3, "ecn": 3,
             "workloads": 3, "applications": 3, "int": 4, "output": 4, "expect": 5}
    lines = text.splitlines()
    while lines and (lines[0].startswith("#") or not lines[0].strip()):
        lines.pop(0)  # the comment at the top: the page says it
    out, step, pending = [], 0, []
    for line in lines:
        if not line.strip():
            out.extend(p.replace("STEP", str(step), 1) for p in pending)
            pending = []
            out.append('<span class="yl" data-step="0"> </span>')
            continue
        top = re.match(r"([a-z_]+):", line)
        if top:
            step = steps.get(top.group(1), 0)
        code, hash_, comment = line.partition("#")
        code = html.escape(code)
        code = re.sub(r"^(\s*-?\s*)([a-z_]+)(:)", r'\1<span class="tok-k">\2</span>\3', code)
        code = re.sub(r"([{,] ?)([a-z_]+)(:)", r'\1<span class="tok-k">\2</span>\3', code)
        code = re.sub(r"(?<![\w.\"-])(\d[\d.]*(?:ms|us|ns|s|Gbps|Mbps)?)(?![\w\"-])",
                      r'<span class="tok-n">\1</span>', code)
        if hash_:
            code += f'<span class="tok-c">#{html.escape(comment)}</span>'
        entry = '<span class="yl" data-step="STEP">' + code + "</span>"
        if not code.strip().startswith("<span class=\"tok-c\">") or top:
            out.extend(p.replace("STEP", str(step), 1) for p in pending)
            pending = []
            out.append(entry.replace("STEP", str(step), 1))
        else:
            pending.append(entry)  # a comment goes with the key under it
    out.extend(p.replace("STEP", str(step), 1) for p in pending)
    return "".join(out)  # each line is a block: a newline in <pre> would add an empty line


def network_markup(nodes, links):
    out = ['<g class="ft-links">']
    for i, (a, b, _, _) in enumerate(links):
        (_, _, x1, y1), (_, _, x2, y2) = nodes[a], nodes[b]
        out.append(f'<line class="ft-link" data-l="{i}" x1="{x1:g}" y1="{y1:g}" x2="{x2:g}" y2="{y2:g}" pathLength="1"/>')
    out.append('</g>')
    out.append('<g class="ft-nodes">')
    for i, (name, kind, x, y) in enumerate(nodes):
        if kind == "host":
            out.append(f'<g class="ft-node ft-host" data-n="{i}" transform="translate({x:g} {y:g})">'
                       f'<circle r="7"/><text y="21">{name}</text></g>')
        else:
            out.append(f'<g class="ft-node ft-{kind}" data-n="{i}" transform="translate({x:g} {y:g})">'
                       f'<rect x="-27" y="-11" width="54" height="22" rx="5"/><text y="4">{name}</text></g>')
    out.append('</g>')
    return "\n".join(out)


def replace(text, name, markup, newline="\n"):
    begin, end = f"<!-- generated: {name} -->", f"<!-- /generated: {name} -->"
    a, b = text.index(begin) + len(begin), text.index(end)
    return text[:a] + newline + markup + newline + text[b:]


def main():
    folder, log = Path(sys.argv[1]), Path(sys.argv[2]).read_text()
    network = json.loads((folder / "network.json").read_text())
    run = json.loads((folder / "run.json").read_text())
    nodes, index = layout(network)
    links, link_at = links_of(network, index)
    ends = {}
    for link in network["links"]:
        if "from_port" in link:
            ends[(link["from"], link["from_port"])] = link["to"]
        ends[(link["to"], link["to_port"])] = link["from"]
    routes, nhops = tables(folder)

    # Queues: the most packets waiting at either end of each link in each frame
    queue, peak = {}, ("", 0, 0)
    for r in rows(folder, "queue_depth"):
        packets = int(r["max_packets"])
        if packets > peak[2]:
            peak = (r["switch"], int(r["port"]), packets)
        if packets >= MIN_QUEUE:
            k = ((int(r["time_ns"]) - 1) // FRAME_NS, link_at[(r["switch"], int(r["port"]))])
            queue[k] = max(queue.get(k, 0), packets)

    # The flows of the workload on the paths of their data, and the probe
    flows_csv = rows(folder, "flows")
    fct = rows(folder, "fct")
    flows = []
    for f in fct:
        data = min((r for r in flows_csv if r["protocol"] == "tcp" and r["src_host"] == f["from"]
                    and r["dst_host"] == f["to"] and int(r["dst_port"]) >= 7000),
                   key=lambda r: abs(int(r["first_tx_ns"]) - int(f["start_ns"])))
        path = path_of(data, network, routes, nhops, ends)
        flows.append([int(f["start_ns"]), int(f["end_ns"]), int(f["size_bytes"]),
                      float(f["slowdown"]), [index[n] for n in path]])
    probe = next(r for r in flows_csv if r["protocol"] == "udp")
    probe_path = path_of(probe, network, routes, nhops, ends)

    # The report whose packet waited longest, hop by hop
    reports = {}
    for r in rows(folder, "int"):
        reports.setdefault(r["report"], []).append(r)
    report = max(reports.values(), key=lambda hops: sum(int(h["hop_latency_ns"] or 0) for h in hops))
    assert [h["switch"] for h in report] == probe_path[1:-1], "INT and the routes disagree"
    hops = [[index[h["switch"]], int(h["ingress_port"]), int(h["egress_port"]),
             int(h["hop_latency_ns"]) if h["hop_latency_ns"] else None,
             int(h["queue_packets"]) if h["queue_packets"] else None] for h in report]

    # Packets through each core switch (counters.csv, the last sample)
    counters = rows(folder, "counters")
    last = max(int(r["time_ns"]) for r in counters)
    cores = {}
    for r in counters:
        if int(r["time_ns"]) == last:
            cores[r["switch"]] = cores.get(r["switch"], 0) + int(r["packets"])

    apps = rows(folder, "apps")
    ended = [f for f in fct if f["end_ns"]]
    checks = re.search(r"expect: (\d+) of (\d+) checks hold", log)
    edge1 = (folder / "tables" / "edge1.txt").read_text().splitlines()
    data = {
        "run": {"p4sim": run["p4sim"], "ns3": run["ns3"], "seed": run["seed"], "run": run["run"],
                "stopNs": run["stop_ns"]},
        "nodes": [[n[0], n[1], n[2], n[3]] for n in nodes],
        "links": [[a, b] for a, b, _, _ in links],
        "frameNs": FRAME_NS,
        "frames": max(f[1] for f in flows) // FRAME_NS + 3,
        "queues": [v for (frame, link), packets in sorted(queue.items()) for v in (frame, link, packets)],
        "flows": flows,
        "probe": {"path": [index[n] for n in probe_path], "timeNs": int(report[0]["time_ns"]),
                  "hops": hops, "collector": index[probe_path[-1]] - 1,
                  "sent": int(next(a for a in apps if a["type"] == "onoff")["tx_packets"]),
                  "received": int(next(a for a in apps if a["type"] == "packet-sink")["rx_packets"])},
        "cores": [cores.get(f"core{c}", 0) for c in range(1, 5)],
        "peak": list(peak),
        "results": {
            "flows": len(fct), "finished": len(ended),
            "fctMedianUs": round(nearest_rank([int(f["fct_ns"]) for f in ended], 50) / 1000, 1),
            "fctP99Us": round(nearest_rank([int(f["fct_ns"]) for f in ended], 99) / 1000, 1),
            "slowdownMedian": nearest_rank([float(f["slowdown"]) for f in ended], 50),
            "slowdownP99": nearest_rank([float(f["slowdown"]) for f in ended], 99),
            "checks": [int(checks.group(1)), int(checks.group(2))],
        },
        "table": {"lines": len(edge1) - 1,
                  "ecmp": sum(1 for line in edge1 if line.startswith("table_add ecmp_nhop")),
                  "sample": [next(l for l in edge1 if " forward 10." in l and "ipv4_lpm" in l),
                             next(l for l in edge1 if "ecmp_select 10.3.1.0" in l),
                             next(l for l in edge1 if l.startswith("table_add ecmp_nhop"))]},
    }
    js = ("/* The run that the p4sim-tools page replays, written by bin/p4sim-tools-run.py from the\n"
          " * results of p4sim-tools' examples/scenarios/fat-tree-web-search.yaml. Do not edit. */\n"
          "window.P4SIM_TOOLS_RUN = " + json.dumps(data, separators=(",", ":")) + ";\n")
    (SITE / "assets" / "tools-run.js").write_text(js, encoding="utf-8", newline="\n")

    page = SITE / "tools" / "index.html"
    text = page.read_text(encoding="utf-8")
    text = replace(text, "scenario", scenario_markup((folder / "scenario.yaml").read_text()), "")
    text = replace(text, "network", network_markup(nodes, links))
    page.write_text(text, encoding="utf-8", newline="\n")
    print(f"tools-run.js: {len(js)} bytes, {len(flows)} flows, {len(queue)} queue samples; "
          f"probe {' > '.join(probe_path)}; cores {data['cores']}; checks {data['results']['checks']}")


if __name__ == "__main__":
    main()

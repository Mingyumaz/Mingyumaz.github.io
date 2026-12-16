/* p4sim-tools page: plays the scenario file step by step on the network, with the data
 * of one run (tools-run.js). A step is drawn as a function of the time since it started,
 * so any moment of it can be drawn at once: a jump draws the step from its start, and
 * reduced motion draws the end of each step. */
(function () {
  "use strict";

  var D = window.P4SIM_TOOLS_RUN;
  var root = document.querySelector("[data-tools-player]");
  if (!D || !root || !root.querySelector(".ft-node")) return;
  root.classList.add("tl-js");

  var NS = "http://www.w3.org/2000/svg";
  var svg = root.querySelector(".tl-net");
  var nodes = [].slice.call(svg.querySelectorAll(".ft-node"));
  var links = [].slice.call(svg.querySelectorAll(".ft-link"));
  var lines = [].slice.call(root.querySelectorAll(".tl-yaml .yl"));
  var yaml = root.querySelector(".tl-yaml");
  var panels = [].slice.call(root.querySelectorAll(".tl-panel"));
  var buttons = [].slice.call(root.querySelectorAll(".tl-steps button"));
  var play = root.querySelector(".tl-play");
  var readout = root.querySelector(".tl-readout");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var HOLD = 1800; // ms at the end of a step before the next

  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function fill(name, value) {
    [].forEach.call(document.querySelectorAll('[data-fill="' + name + '"]'), function (e) {
      e.textContent = value;
    });
  }
  function toggle(e, name, on) {
    if (e.classList.contains(name) !== on) e.classList.toggle(name, on);
  }
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function kilo(n) { return n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n); }
  function us(ns) { return ns === null ? "–" : ns < 1000 ? ns + " ns" : (ns / 1000).toFixed(1) + " µs"; }

  var index = {};
  D.nodes.forEach(function (n, i) { index[n[0]] = i; });
  var SWITCHES = 20;
  var over = el("g", { "class": "tl-over" });
  svg.insertBefore(over, svg.querySelector(".ft-nodes"));
  var top = el("g", { "class": "tl-top" }, svg);

  // A path of nodes: its points and lengths, for a point at a fraction of it
  function track(path) {
    var pts = path.map(function (i) { return [D.nodes[i][2], D.nodes[i][3]]; });
    var len = [0];
    for (var i = 1; i < pts.length; i++) {
      len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    return { path: path, pts: pts, len: len, total: len[len.length - 1] };
  }
  function at(tr, f) {
    var d = clamp(f) * tr.total, i = 1;
    while (i < tr.len.length - 1 && tr.len[i] < d) i++;
    var s = (d - tr.len[i - 1]) / ((tr.len[i] - tr.len[i - 1]) || 1);
    return [tr.pts[i - 1][0] + s * (tr.pts[i][0] - tr.pts[i - 1][0]),
            tr.pts[i - 1][1] + s * (tr.pts[i][1] - tr.pts[i - 1][1])];
  }
  function line(tr, cls) {
    return el("polyline", { "class": "tl-path " + cls, points: tr.pts.map(String).join(" ") }, over);
  }

  // The data of the run
  var qframes = [];
  for (var q = 0; q < D.queues.length; q += 3) {
    (qframes[D.queues[q]] = qframes[D.queues[q]] || []).push([D.queues[q + 1], D.queues[q + 2]]);
  }
  var flows = D.flows.map(function (f) {
    return { start: f[0], end: f[1], tr: track(f[4]), from: f[4][0], to: f[4][f[4].length - 1] };
  });
  var probe = track(D.probe.path);
  var equal = [["agg1", "core1", "agg7"], ["agg1", "core2", "agg7"],
               ["agg2", "core3", "agg8"], ["agg2", "core4", "agg8"]].map(function (mid) {
    return track(["h1", "edge1"].concat(mid, ["edge8", "h16"]).map(function (n) { return index[n]; }));
  });

  // Text of the panels
  fill("total", flows.length);
  fill("table", "tables/edge1.txt has " + D.table.lines + " commands; " + D.table.ecmp +
       " of them are the entries of its ECMP group, 16 for each next switch, in an order of edge1:");
  fill("tablelines", D.table.sample.join("\n") + "\n...");
  var intList = root.querySelector('[data-fill="int"]');
  var head = document.createElement("li");
  head.className = "head";
  head.innerHTML = "<span>switch</span><span>ports</span><span>hop latency</span><span>queue</span>";
  intList.appendChild(head);
  var stamps = D.probe.hops.map(function (h) {
    var li = document.createElement("li");
    [D.nodes[h[0]][0], h[1] + " → " + h[2], us(h[3]), h[4] === null ? "–" : h[4] + " pkts"]
      .forEach(function (text) {
        var s = document.createElement("span");
        s.textContent = text;
        li.appendChild(s);
      });
    intList.appendChild(li);
    return li;
  });
  var r = D.results;
  var checks = [].slice.call(root.querySelectorAll(".tl-checks li"));
  fill("summary", r.finished + " of " + r.flows + " flows finished: completion time median " +
       (r.fctMedianUs / 1000).toFixed(1) + " ms, 99th percentile " + Math.round(r.fctP99Us / 1000) +
       " ms; slowdown median " + r.slowdownMedian.toFixed(2) + ", 99th percentile " +
       r.slowdownP99.toFixed(1) + ". expect: " + r.checks[0] + " of " + r.checks[1] + " checks hold.");
  fill("foot", "Replayed from one run of the example with P4sim on ns-" +
       D.run.ns3 + ", seed " + D.run.seed + ", run " + D.run.run + ". The dots show which flows " +
       "send and on which path, not their rate; the colours show the most packets that waited " +
       "at the ports of a link in each 2 ms of the run.");

  // The packets through each core switch, over the core switches
  var coreLabels = D.cores.map(function (n, c) {
    var t = el("text", { "class": "tl-count", x: D.nodes[c][2], y: D.nodes[c][3] - 17 }, top);
    t.textContent = kilo(n) + " pkts";
    t.style.display = "none";
    return t;
  });
  function cores(show) {
    coreLabels.forEach(function (t) { t.style.display = show ? "" : "none"; });
  }

  // The steps: a duration and a drawing of each moment of it
  var dots = [];
  function dot(i) {
    while (dots.length <= i) dots.push(el("circle", { "class": "tl-dot", r: 2.6 }, over));
    return dots[i];
  }
  var drawn = {}; // what a step has added to the stage since it began

  var STEPS = [null, {
    name: "Network", dur: 3400,
    draw: function (ms) {
      var tier = function (i) { return i < 4 ? 0 : i < 12 ? 1 : i < SWITCHES ? 2 : 3; };
      var shown = { s: 0, h: 0, l: 0 };
      var onAt = D.nodes.map(function (n, i) {
        var first = [0, 4, 12, 20][tier(i)];
        return tier(i) * 520 + (i - first) * 38;
      });
      nodes.forEach(function (e, i) {
        var on = ms >= onAt[i];
        toggle(e, "on", on);
        if (on) shown[i < SWITCHES ? "s" : "h"]++;
      });
      links.forEach(function (e, i) {
        var on = ms >= Math.max(onAt[D.links[i][0]], onAt[D.links[i][1]]) + 160;
        toggle(e, "on", on);
        if (on) shown.l++;
      });
      fill("switches-n", shown.s);
      [["switches", shown.s], ["hosts", shown.h], ["links", shown.l]].forEach(function (c) {
        var b = root.querySelector('[data-count="' + c[0] + '"]');
        if (b) b.textContent = c[1];
      });
    }
  }, {
    name: "Routes", dur: 6200,
    draw: function (ms) {
      nodes.forEach(function (e, i) { if (i < SWITCHES) toggle(e, "p4", ms >= i * 40); });
      if (!drawn.equal) drawn.equal = equal.map(function (tr) { return line(tr, ""); });
      drawn.equal.forEach(function (p, k) {
        var t0 = 1200 + k * 1100;
        p.style.display = ms >= t0 ? "" : "none";
        p.style.opacity = ms >= t0 && ms < t0 + 1100 && ms < 5600 ? "0.55" : "0.22";
      });
    }
  }, {
    name: "Traffic", dur: D.frames * 46,
    draw: function (ms) {
      var dur = STEPS[3].dur, end = ms >= dur;
      var t = clamp(ms / dur) * D.frames * D.frameNs;
      var frame = end ? -1 : Math.floor(t / D.frameNs);
      var level = {};
      (qframes[frame] || []).forEach(function (v) { level[v[0]] = v[1]; });
      links.forEach(function (e, i) {
        var p = level[i] || 0;
        var c = p >= 60 ? 4 : p >= 30 ? 3 : p >= 10 ? 2 : p >= 2 ? 1 : 0;
        for (var k = 1; k <= 4; k++) toggle(e, "q" + k, c === k);
      });
      var send = {}, done = {}, active = 0, finished = 0, n = 0;
      flows.forEach(function (f, i) {
        if (t >= f.end) {
          finished++;
          if (t < f.end + 6e6) done[f.to] = true;
          return;
        }
        if (t < f.start || end) return;
        active++;
        send[f.from] = true;
        for (var k = 0; k < 3; k++) {
          var pt = at(f.tr, (ms / 1150 + k / 3 + i * 0.137) % 1);
          var c = dot(n++);
          c.setAttribute("cx", pt[0].toFixed(1));
          c.setAttribute("cy", pt[1].toFixed(1));
          c.style.display = "";
        }
      });
      for (var j = n; j < dots.length; j++) dots[j].style.display = "none";
      nodes.forEach(function (e, i) {
        if (i >= SWITCHES) {
          toggle(e, "send", !!send[i]);
          toggle(e, "done", !!done[i] && !send[i]);
        }
      });
      cores(end);
      fill("time", end ? Math.round(D.frames * D.frameNs / 1e6) : Math.round(t / 1e6));
      fill("active", active);
      fill("done", finished);
    }
  }, {
    name: "Telemetry", dur: 6400,
    draw: function (ms) {
      if (!drawn.probe) {
        drawn.probe = line(probe, "probe");
        var sink = D.probe.path[D.probe.path.length - 2];
        drawn.report = track([sink, D.probe.collector]);
        drawn.reportLine = line(drawn.report, "report");
        drawn.pkt = el("rect", { "class": "tl-probe-pkt", width: 9, height: 9, rx: 2 }, top);
      }
      var SEG = 720, segs = probe.path.length - 1, travel = SEG * segs;
      var f = clamp(ms / travel), pt;
      var reportT = clamp((ms - travel - 250) / 900);
      if (ms < travel + 250) pt = at(probe, f);
      else pt = at(drawn.report, reportT);
      drawn.pkt.setAttribute("x", (pt[0] - 4.5).toFixed(1));
      drawn.pkt.setAttribute("y", (pt[1] - 4.5).toFixed(1));
      drawn.pkt.style.display = ms >= travel + 250 + 900 ? "none" : "";
      drawn.reportLine.style.display = ms >= travel ? "" : "none";
      stamps.forEach(function (li, k) { toggle(li, "on", ms >= SEG * (k + 1) - 80); });
      toggle(nodes[D.probe.collector], "collector", ms >= travel + 250 + 900);
      toggle(nodes[D.probe.path[0]], "send", ms < travel);
    }
  }, {
    name: "Checks", dur: 400 + checks.length * 320 + 900,
    draw: function (ms) {
      checks.forEach(function (li, k) { toggle(li, "on", ms >= 400 + k * 320); });
      cores(true);
    }
  }];

  // Moving between steps
  var step = 0, start = 0, elapsed = 0, playing = !reduce, visible = false, raf = 0;

  function clear() {
    nodes.forEach(function (e) { e.classList.remove("on", "p4", "send", "done", "collector"); });
    links.forEach(function (e) { e.classList.remove("on", "q1", "q2", "q3", "q4"); });
    while (over.firstChild) over.removeChild(over.firstChild);
    while (top.childNodes.length > coreLabels.length) top.removeChild(top.lastChild);
    dots = [];
    drawn = {};
    cores(false);
    stamps.forEach(function (li) { li.classList.remove("on"); });
    checks.forEach(function (li) { li.classList.remove("on"); });
  }

  function enter(s) {
    step = s;
    clear();
    if (s >= 2) {
      nodes.forEach(function (e) { e.classList.add("on"); });
      links.forEach(function (e) { e.classList.add("on"); });
    }
    if (s >= 3) nodes.forEach(function (e, i) { if (i < SWITCHES) e.classList.add("p4"); });
    panels.forEach(function (p) { toggle(p, "on", p.getAttribute("data-panel") === String(s)); });
    buttons.forEach(function (b) {
      if (b.getAttribute("data-step") === String(s)) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
      b.style.setProperty("--p", 0);
    });
    var first = null;
    lines.forEach(function (l) {
      var on = l.getAttribute("data-step") === String(s);
      toggle(l, "on", on);
      if (on && !first) first = l;
    });
    if (first) {
      var y = first.getBoundingClientRect().top - yaml.getBoundingClientRect().top + yaml.scrollTop;
      yaml.scrollTop = Math.max(0, y - 24);
    }
    readout.textContent = "Step " + s + " of 5 · " + STEPS[s].name;
  }

  function draw(ms) {
    var dur = STEPS[step].dur;
    STEPS[step].draw(Math.min(ms, dur));
    var b = buttons[step - 1];
    if (b) b.style.setProperty("--p", clamp(ms / dur).toFixed(3));
  }

  function running() { return playing && visible && !document.hidden; }

  function frame(now) {
    raf = 0;
    if (!running()) return;
    elapsed = now - start;
    if (elapsed >= STEPS[step].dur + HOLD) {
      enter(step % 5 + 1);
      start = now;
      elapsed = 0;
    }
    draw(elapsed);
    raf = requestAnimationFrame(frame);
  }

  function resume() {
    if (raf || !running()) return;
    start = performance.now() - elapsed;
    raf = requestAnimationFrame(frame);
  }

  function setPlaying(on) {
    playing = on;
    play.classList.toggle("paused", !on);
    play.setAttribute("aria-label", on ? "Pause" : "Play");
    play.setAttribute("title", on ? "Pause" : "Play");
    if (on) resume();
  }

  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      enter(Number(b.getAttribute("data-step")));
      elapsed = 0;
      start = performance.now();
      if (reduce || !playing) {
        elapsed = STEPS[step].dur;
        draw(elapsed);
      } else {
        draw(0);
      }
    });
  });
  play.addEventListener("click", function () {
    if (!playing && elapsed >= STEPS[step].dur) { // at the end of a step: go on with the next
      enter(step % 5 + 1);
      elapsed = 0;
    }
    setPlaying(!playing);
  });
  if (reduce) play.hidden = true;

  document.addEventListener("visibilitychange", resume);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      resume();
    }, { threshold: 0.35 }).observe(root.querySelector(".tl-stage"));
  } else {
    visible = true;
  }

  enter(1);
  if (reduce) {
    elapsed = STEPS[1].dur;
    draw(elapsed);
  } else {
    draw(0);
    resume();
  }
})();

// Inside the switch: step players for the animated walkthroughs.
// Each player shows one step at a time. A step is an async run() that animates,
// plus an optional after() that sets its end state instantly; jumping to step i
// replays after() of steps 0..i-1 before running step i.
(function () {
  "use strict";

  var reduceMQ = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function reduced() { return !!(reduceMQ && reduceMQ.matches); }
  var ABORT = { aborted: true };
  var STATE_CLASSES = ["on", "on-amber", "on-violet", "show", "new", "hit", "changed", "lit", "tick", "wait"];

  function Signal() { this.aborted = false; this.fns = []; }
  Signal.prototype.on = function (fn) { if (this.aborted) fn(); else this.fns.push(fn); };
  Signal.prototype.abort = function () {
    if (this.aborted) return;
    this.aborted = true;
    this.fns.forEach(function (f) { f(); });
    this.fns = [];
  };

  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOutBack(t) { var c = 1.4; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
  function $(id) { return document.getElementById(id); }

  function delay(ms, sig) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(resolve, ms);
      sig.on(function () { clearTimeout(t); reject(ABORT); });
    });
  }

  // ---------- context handed to every step ----------
  function Ctx(player, sig, instant) {
    this.p = player;
    this.sig = sig;
    this.instant = instant || reduced();
    this.mode = player.root.getAttribute("data-mode") || "";
  }
  Ctx.prototype.wait = function (ms) {
    if (this.sig.aborted) return Promise.reject(ABORT);
    return this.instant ? Promise.resolve() : delay(ms, this.sig);
  };
  Ctx.prototype.tween = function (ms, fn, ease) {
    var sig = this.sig;
    if (sig.aborted) return Promise.reject(ABORT);
    if (this.instant || ms <= 0) { fn(1); return Promise.resolve(); }
    ease = ease || easeInOut;
    return new Promise(function (resolve, reject) {
      var start = null;
      function frame(now) {
        if (sig.aborted) { reject(ABORT); return; }
        if (start === null) start = now;
        var t = Math.min(1, (now - start) / ms);
        fn(ease(t));
        if (t < 1) requestAnimationFrame(frame); else resolve();
      }
      requestAnimationFrame(frame);
    });
  };
  Ctx.prototype.add = function (id, cls) { var el = $(id); if (el) el.classList.add(cls || "on"); };
  Ctx.prototype.rm = function (id, cls) { var el = $(id); if (el) el.classList.remove(cls || "on"); };
  Ctx.prototype.show = function (id) { this.add(id, "show"); };
  Ctx.prototype.hide = function (id) { this.rm(id, "show"); };
  Ctx.prototype.text = function (id, s) {
    var el = $(id);
    if (!el) return;
    if (!el.hasAttribute("data-orig")) el.setAttribute("data-orig", el.textContent);
    el.textContent = s;
  };
  Ctx.prototype.place = function (id, pathId, frac) {
    var el = $(id), path = $(pathId);
    var pt = path.getPointAtLength(path.getTotalLength() * frac);
    el.setAttribute("transform", "translate(" + pt.x.toFixed(2) + " " + pt.y.toFixed(2) + ")");
    return pt;
  };
  Ctx.prototype.move = function (id, pathId, ms, opts) {
    var self = this;
    opts = opts || {};
    var from = opts.from || 0, to = opts.to === undefined ? 1 : opts.to;
    this.show(id);
    return this.tween(ms, function (t) {
      var pt = self.place(id, pathId, from + (to - from) * t);
      if (opts.onFrame) opts.onFrame(pt);
      self.follow(id);
    }, opts.ease);
  };
  // when the stage scrolls sideways (phones), keep a moving element in view
  Ctx.prototype.follow = function (id) {
    if (this.instant) return;
    var stage = this.p.stageEl;
    if (stage.scrollWidth <= stage.clientWidth + 1) return;
    var el = typeof id === "string" ? $(id) : id;
    var r = el.getBoundingClientRect(), s = stage.getBoundingClientRect();
    var center = r.left + r.width / 2 - s.left + stage.scrollLeft;
    var target = Math.max(0, Math.min(stage.scrollWidth - stage.clientWidth, center - stage.clientWidth / 2));
    stage.scrollLeft += (target - stage.scrollLeft) * 0.12;
  };
  // briefly pull the header segments of a packet apart, as if parsed
  Ctx.prototype.spread = function (id) {
    if (this.instant) return Promise.resolve();
    var segs = $(id).querySelectorAll(".seg");
    var mid = (segs.length - 1) / 2;
    Array.prototype.forEach.call(segs, function (s, i) {
      s.style.transform = "translate(" + ((i - mid) * 4) + "px, -3px)";
    });
    var self = this;
    return this.wait(420).then(function () {
      Array.prototype.forEach.call(segs, function (s) { s.style.transform = ""; });
      return self.wait(300);
    });
  };

  // ---------- player ----------
  var ICONS = {
    prev: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 3 4.5 8l6 5z"/></svg>',
    next: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3l6 5-6 5z"/></svg>',
    play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3l8 5-8 5z"/></svg>',
    pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3h3v10H4zM9 3h3v10H9z"/></svg>'
  };

  function Player(root, def) {
    var self = this;
    this.root = root;
    this.def = def;
    this.svg = root.querySelector(".stage svg");
    this.stageEl = root.querySelector(".stage");
    this.items = Array.prototype.slice.call(root.querySelectorAll(".step-item"));
    this.caption = root.querySelector(".stage-caption");
    this.n = def.steps.length;
    this.i = 0;
    this.auto = !reduced();
    this.visible = false;
    this.started = false;
    this.done = false;
    this.sig = null;
    this.state = {};
    this.buildControls(root.querySelector(".controls"));
    var hint = document.createElement("p");
    hint.className = "stage-scroll-hint";
    hint.textContent = "← swipe the diagram to see all of it →";
    this.stageEl.insertAdjacentElement("afterend", hint);
    this.items.forEach(function (item, k) {
      item.addEventListener("click", function (e) {
        if (e.target.closest && e.target.closest(".copy-btn")) return;
        self.user(k);
      });
    });
    if ("IntersectionObserver" in window) {
      this.io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (self.hidden()) return;                          // a tab hid it: resume() watches again
          self.visible = en.isIntersecting;
          // the first time in view, or again after a tab showed it (resume): play from the current step
          if (self.visible && !self.started) { self.started = true; self.go(self.i); }
          else if (self.visible && self.done) self.scheduleNext();
        });
      }, { threshold: 0.35 });
      this.io.observe(this.stageEl);
    } else {
      this.visible = true;
      this.started = true;
      this.go(0);
    }
    // show step 1 at once, so the stage is never blank before it scrolls in
    this.paint(0);
  }

  Player.prototype.buildControls = function (box) {
    var self = this;
    box.innerHTML =
      '<button type="button" class="ctrl-btn" data-act="prev" aria-label="Previous step">' + ICONS.prev + "</button>" +
      '<button type="button" class="ctrl-btn play" data-act="play"></button>' +
      '<button type="button" class="ctrl-btn" data-act="next" aria-label="Next step">' + ICONS.next + "</button>" +
      '<div class="progress"></div><span class="step-count"></span>';
    this.playBtn = box.querySelector('[data-act="play"]');
    this.count = box.querySelector(".step-count");
    var prog = box.querySelector(".progress");
    this.bars = [];
    for (var k = 0; k < this.n; k++) {
      var b = document.createElement("button");
      b.type = "button";
      var title = this.items[k] ? this.items[k].querySelector(".step-title").lastChild.textContent : "";
      b.setAttribute("aria-label", "Step " + (k + 1) + ": " + title);
      b.title = title;
      (function (k) { b.addEventListener("click", function () { self.user(k); }); })(k);
      prog.appendChild(b);
      this.bars.push(b);
    }
    box.querySelector('[data-act="prev"]').addEventListener("click", function () { self.user(self.i - 1); });
    box.querySelector('[data-act="next"]').addEventListener("click", function () { self.user(self.i + 1); });
    this.playBtn.addEventListener("click", function () {
      if (self.auto) { self.setAuto(false); return; }
      self.setAuto(true);
      if (self.done) self.go(self.i === self.n - 1 ? 0 : self.i + 1);
    });
    this.setAuto(this.auto);
  };

  Player.prototype.setAuto = function (on) {
    this.auto = on;
    this.playBtn.innerHTML = on ? ICONS.pause : ICONS.play;
    this.playBtn.setAttribute("aria-label", on ? "Pause" : "Play");
  };

  Player.prototype.user = function (k) {
    this.started = true;   // a click before the stage scrolls in must not be overridden
    this.setAuto(false);
    this.go(k);
  };

  Player.prototype.ui = function () {
    var i = this.i;
    this.items.forEach(function (it, k) { it.classList.toggle("active", k === i); });
    this.bars.forEach(function (b, k) {
      b.classList.toggle("done", k < i);
      b.classList.toggle("active", k === i);
      if (k === i) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    });
    this.count.textContent = (i + 1) + " / " + this.n;
    if (this.caption && this.items[i]) {
      var item = this.items[i];
      this.caption.innerHTML = "";
      var head = document.createElement("strong");
      var num = document.createElement("span");
      num.className = "n";
      num.textContent = (i < 9 ? "0" : "") + (i + 1);
      head.appendChild(num);
      head.appendChild(document.createTextNode(item.querySelector(".step-title").lastChild.textContent));
      this.caption.appendChild(head);
      this.caption.classList.remove("swap");
      void this.caption.offsetWidth;
      this.caption.classList.add("swap");
      Array.prototype.forEach.call(item.children, function (ch) {
        if (ch.classList.contains("step-title")) return;
        var c = ch.cloneNode(true);
        var btn = c.querySelector && c.querySelector(".copy-btn");
        if (btn) btn.remove();
        this.caption.appendChild(c);
      }, this);
    }
  };

  Player.prototype.reset = function (ctx) {
    var svg = this.svg;
    STATE_CLASSES.forEach(function (cls) {
      Array.prototype.forEach.call(svg.querySelectorAll("." + cls), function (el) { el.classList.remove(cls); });
    });
    Array.prototype.forEach.call(svg.querySelectorAll("[data-orig]"), function (el) {
      el.textContent = el.getAttribute("data-orig");
    });
    Array.prototype.forEach.call(svg.querySelectorAll(".seg"), function (s) { s.style.transform = ""; });
    if (this.def.reset) this.def.reset(ctx);
  };

  // set the end state of steps 0..i-1 and the start of step i, without running it
  Player.prototype.paint = function (i) {
    var sig = new Signal();
    var ctx = new Ctx(this, sig, true);
    this.reset(ctx);
    var steps = this.def.steps, chain = Promise.resolve();
    for (var k = 0; k < i; k++) {
      (function (s) { chain = chain.then(function () { return s.after ? s.after(ctx) : null; }); })(steps[k]);
    }
    return chain;
  };

  Player.prototype.go = function (i) {
    var self = this;
    if (this.sig) this.sig.abort();
    var sig = this.sig = new Signal();
    this.i = ((i % this.n) + this.n) % this.n;
    this.done = false;
    this.ui();
    this.paint(this.i).then(function () {
      if (sig.aborted) throw ABORT;
      return self.def.steps[self.i].run(new Ctx(self, sig, false));
    }).then(function () {
      if (sig.aborted) return;
      self.done = true;
      self.scheduleNext();
    }).catch(function (e) {
      if (e !== ABORT && window.console) console.error(e);
    });
  };

  Player.prototype.hidden = function () { return !!this.root.closest("[hidden]"); };
  // a tab hides the player: stop the step, and stop watching the stage (reports
  // that are still queued are dropped)
  Player.prototype.suspend = function () {
    if (this.sig) this.sig.abort();
    this.sig = null;
    this.started = false;
    this.done = false;
    this.visible = false;
    if (this.io) { this.io.unobserve(this.stageEl); this.io.takeRecords(); }
  };
  // the tab shows it again: watch the stage anew, whose first report plays the
  // current step once it is in view; without IntersectionObserver, play at once
  Player.prototype.resume = function () {
    if (this.io) { this.io.observe(this.stageEl); return; }
    this.visible = true;
    if (!this.started) { this.started = true; this.go(this.i); }
  };

  Player.prototype.scheduleNext = function () {
    var self = this, sig = this.sig;
    if (!this.auto || !this.visible || !sig || sig.aborted) return;
    var last = this.i === this.n - 1;
    delay(last ? 3200 : 1400, sig).then(function () {
      if (!self.auto || !self.visible) return;
      self.go(last ? 0 : self.i + 1);
    }).catch(function () {});
  };

  // ======================================================================
  // Chapter 1: the switch in ns-3
  // ======================================================================
  var chapterSwitch = {
    steps: [
      { // 01 a NetDevice with ports
        run: async function (c) {
          c.add("s1-switch");
          for (var k = 0; k < 4; k++) { await c.wait(180); c.add("s1-p" + k); }
          await c.wait(700);
        }
      },
      { // 02 the control plane installs a rule
        run: async function (c) {
          c.add("s1-ctrl", "on-violet");
          c.add("s1-ctrlwire", "on-violet");
          c.add("s1-thrift", "on-violet");
          c.add("s1-ctrlmsg", "on-violet");
          c.show("s1-cmd");
          c.place("s1-msg", "s1-p-ctrl", 0);
          await c.wait(250);
          await c.move("s1-msg", "s1-p-ctrl", 1800);
          c.hide("s1-msg");
          c.show("s1-row2g");
          c.add("s1-row2", "new");
          await c.wait(900);
        },
        after: function (c) { c.show("s1-row2g"); }
      },
      { // 03 a packet arrives and is parsed
        run: async function (c) {
          c.add("s1-h1");
          c.place("s1-pkt", "s1-p-in", 0);
          await c.move("s1-pkt", "s1-p-in", 1600, {
            onFrame: function (p) {
              if (p.y < 352) c.add("s1-p0");
              if (p.y < 276) c.add("s1-parser");
            }
          });
          c.text("s1-parser-sub", "dst = 10.1.1.2");
          c.add("s1-parser-sub", "changed");
          await c.spread("s1-pkt");
          await c.wait(600);
        },
        after: function (c) {
          c.place("s1-pkt", "s1-p-in", 1);
          c.show("s1-pkt");
          c.text("s1-parser-sub", "dst = 10.1.1.2");
        }
      },
      { // 04 match and act
        run: async function (c) {
          c.add("s1-table");
          await c.move("s1-pkt", "s1-p-mid", 1100);
          c.add("s1-row2", "hit");
          c.show("s1-hit");
          await c.wait(1100);
        },
        after: function (c) {
          c.place("s1-pkt", "s1-p-mid", 1);
          c.show("s1-pkt");
          c.add("s1-row2", "hit");
          c.show("s1-hit");
        }
      },
      { // 05 out of port 3
        run: async function (c) {
          c.add("s1-link2");
          await c.move("s1-pkt", "s1-p-out", 1700, {
            onFrame: function (p) { if (p.y > 300) c.add("s1-p3"); }
          });
          c.hide("s1-pkt");
          c.add("s1-h2");
          c.text("s1-h2-sub", "received ✓");
          c.add("s1-h2-sub", "changed");
          await c.wait(1200);
        },
        after: function (c) { c.hide("s1-pkt"); c.text("s1-h2-sub", "received ✓"); }
      },
      { // 06 a digest reports Host 1; the controller adds its rule
        run: async function (c) {
          c.add("s1-table");
          c.add("s1-thrift", "on-violet");
          c.add("s1-ctrlmsg", "on-violet");
          c.text("s1-cmd", "digest: 10.1.1.1 on port 0");
          c.show("s1-cmd");
          c.place("s1-msg", "s1-p-dig", 0);
          await c.wait(300);
          await c.move("s1-msg", "s1-p-dig", 1700);
          c.add("s1-ctrl", "on-violet");
          c.add("s1-ctrlwire", "on-violet");
          await c.wait(500);
          c.text("s1-cmd", "table_add ipv4_nhop 10.1.1.1 → port 0");
          await c.move("s1-msg", "s1-p-learn", 1700);
          c.hide("s1-msg");
          c.show("s1-row1g");
          c.add("s1-row1", "new");
          await c.wait(1200);
        },
        after: function (c) { c.show("s1-row1g"); }
      }
    ]
  };

  // ======================================================================
  // Chapter 2: pipeline and traffic manager
  // ======================================================================
  // port 3 has sent a frame and takes its next packet
  function portFree(c) {
    c.add("s2-free", "on-amber");
    return c.wait(380).then(function () { c.rm("s2-free", "on-amber"); return c.wait(120); });
  }

  var chapterPipeline = {
    reset: function () {},
    steps: [
      { // 01 configuration
        run: async function (c) {
          c.add("s2-cfg-ns3", "on-amber");
          c.add("s2-cfg-p4");
          await c.wait(450);
          var p4 = ["s2-parser", "s2-ing", "s2-eg", "s2-dep"];
          for (var k = 0; k < p4.length; k++) { c.add(p4[k]); await c.wait(170); }
          var ns3 = ["s2-in", "s2-tm", "s2-p0", "s2-p3"];
          for (k = 0; k < ns3.length; k++) { c.add(ns3[k], "on-amber"); await c.wait(170); }
          await c.wait(1100);
        }
      },
      { // 02 input buffer
        run: async function (c) {
          c.add("s2-in", "on-amber");
          c.place("s2-pkt", "s2-pA", 0);
          await c.move("s2-pkt", "s2-pA", 1400, {
            onFrame: function (p) { if (p.x > 20) c.add("s2-p0", "on-amber"); }
          });
          c.add("s2-lane-ext", "on-amber");
          await c.wait(500);
          c.add("s2-lane-int", "on-amber");
          await c.wait(900);
        },
        after: function (c) { c.place("s2-pkt", "s2-pA", 1); c.show("s2-pkt"); }
      },
      { // 03 parse
        run: async function (c) {
          c.add("s2-parser");
          await c.move("s2-pkt", "s2-pB", 900);
          await c.spread("s2-pkt");
          c.show("s2-phv");
          await c.wait(1000);
        },
        after: function (c) { c.place("s2-pkt", "s2-pB", 1); c.show("s2-pkt"); c.show("s2-phv"); }
      },
      { // 04 ingress
        run: async function (c) {
          c.add("s2-ing");
          await c.move("s2-pkt", "s2-pC", 1800, {
            onFrame: function (p) {
              if (p.x > 270) c.add("s2-i1");
              if (p.x > 314) c.add("s2-i2");
              if (p.x > 358) c.add("s2-i3");
            }
          });
          c.text("s2-phv-2", "egress_spec = 3   priority = 5");
          c.add("s2-phv-2", "changed");
          await c.wait(1100);
        },
        after: function (c) {
          c.place("s2-pkt", "s2-pC", 1);
          c.show("s2-pkt");
          c.text("s2-phv-2", "egress_spec = 3   priority = 5");
        }
      },
      { // 05 traffic manager: queue 7 is served before queue 5
        run: async function (c) {
          c.add("s2-tm", "on-amber");
          c.place("s2-bg7", "s2-pBg7", 0); c.show("s2-bg7"); c.add("s2-q7", "on-amber");
          c.place("s2-bg5", "s2-pE", 0); c.show("s2-bg5"); c.add("s2-q5", "on-amber");
          await c.move("s2-pkt", "s2-pD", 1100);
          await c.wait(350);
          await portFree(c);
          await c.move("s2-bg7", "s2-pBg7", 1200);
          c.hide("s2-bg7"); c.rm("s2-q7", "on-amber");
          await portFree(c);
          await c.move("s2-bg5", "s2-pE", 1200);
          c.hide("s2-bg5");
          await portFree(c);
          await c.move("s2-pkt", "s2-pAdv", 450);
          await c.wait(600);
        },
        after: function (c) { c.place("s2-pkt", "s2-pAdv", 1); c.show("s2-pkt"); c.show("s2-phv"); }
      },
      { // 06 egress, deparser, out
        run: async function (c) {
          c.add("s2-eg");
          await c.move("s2-pkt", "s2-pE", 2300, {
            onFrame: function (p) {
              if (p.x > 590) c.add("s2-e1");
              if (p.x > 646) c.add("s2-e2");
              if (p.x > 712) { c.add("s2-dep"); c.hide("s2-phv"); }
              if (p.x > 798) c.add("s2-p3");
            }
          });
          c.hide("s2-pkt");
          await c.wait(700);
        },
        after: function (c) { c.hide("s2-pkt"); c.hide("s2-phv"); }
      },
      { // 07 loops and copies
        run: async function (c) {
          c.show("s2-loops");
          await c.wait(500);
          c.place("s2-copy", "s2-pResub", 0);
          await c.move("s2-copy", "s2-pResub", 1700);
          c.add("s2-lane-int", "on-amber");
          await c.wait(350);
          c.place("s2-copy", "s2-pRecirc", 0);
          await c.move("s2-copy", "s2-pRecirc", 2000);
          await c.wait(350);
          c.place("s2-copy", "s2-pE2E", 0);
          await c.move("s2-copy", "s2-pE2E", 1200);
          c.add("s2-tm", "on-amber");
          c.hide("s2-copy");
          await c.wait(1000);
        }
      }
    ]
  };

  // ======================================================================
  // Chapter 3: queues and the egress
  // The steps follow P4CoreV1model, NSQueueingLogicPriRL (utils/p4-queue.h) and
  // doc/event-driven-tm-scheduler.md: priority p -> queue p; a packet that finds
  // its queue full is dropped; a queue with a rate stamps each packet
  // due = max(arrival, due of the previous one + 1 / rate), a queue without one
  // due = arrival. Port 1 sends one frame at a time; when the last bit has left,
  // it takes the highest queue whose head is due (or waits for the earliest due
  // time), and the egress runs then. Times are in µs: a 1042-byte frame takes
  // FT = 83.36 µs at 100 Mbps, and packets arrive DT = 8.336 µs apart over
  // Host 0's 1 Gbps link.
  // ======================================================================
  var SVGNS = "http://www.w3.org/2000/svg";
  var QY = 228;                                              // main line
  var FT = 83.36, DT = 8.336, WIRE_W = 56;
  function qLaneY(k) { return 116 + (7 - k) * 24 + 9; }       // centre of lane k
  function qSlotX(j) { return 584 - j * 21; }                 // j-th packet from the head
  function qInX(j) { return 266 - j * 19; }                   // j-th packet in the input buffer
  function fmtNs(us) { return String(Math.round(us * 1000)).replace(/\B(?=(\d{3})+(?!\d))/g, " "); }
  function fmtUs(us) { return (Math.round(us * 10) / 10).toFixed(1); }

  function qPos(el, x, y) {
    el._x = x; el._y = y;
    el.setAttribute("transform", "translate(" + x.toFixed(2) + " " + y.toFixed(2) + ")");
  }
  // a packet of flow f (f = 0: an earlier frame of other traffic)
  function qMake(f) {
    var g = document.createElementNS(SVGNS, "g");
    g.setAttribute("class", "qp f" + f);
    var r = document.createElementNS(SVGNS, "rect");
    [["x", "-8.5"], ["y", "-6"], ["width", "17"], ["height", "12"], ["rx", "3"]].forEach(function (a) { r.setAttribute(a[0], a[1]); });
    var t = document.createElementNS(SVGNS, "text");
    t.setAttribute("y", "3");
    t.setAttribute("text-anchor", "middle");
    t.textContent = f ? String(f) : "";
    g.appendChild(r);
    g.appendChild(t);
    g._f = f;
    $("q-pkts").appendChild(g);
    return g;
  }
  // move a packet along a polyline at constant speed
  function qFly(c, el, pts, ms) {
    var lens = [], total = 0;
    for (var i = 1; i < pts.length; i++) {
      var l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      lens.push(l);
      total += l;
    }
    return c.tween(ms, function (t) {
      var d = t * total, k = 0;
      while (k < lens.length - 1 && d > lens[k]) { d -= lens[k]; k++; }
      var u = lens[k] ? Math.min(1, d / lens[k]) : 1;
      qPos(el, pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u);
      c.follow(el);
    });
  }
  // slide the packets of lane k to their slots (packets still flying in keep flying)
  function qLane(c, k, ms) {
    var y = qLaneY(k), items = [];
    c.p.state.q[k].forEach(function (el, j) {
      if (!el._flying) items.push({ el: el, from: el._x, to: qSlotX(j) });
    });
    return c.tween(ms, function (t) {
      items.forEach(function (it) { qPos(it.el, it.from + (it.to - it.from) * t, y); });
    });
  }
  // light only these boxes
  function lit(c, ids) {
    Array.prototype.forEach.call(c.p.svg.querySelectorAll(".box.on"), function (el) { el.classList.remove("on"); });
    ids.forEach(function (id) { c.add(id); });
  }
  function noop() {}

  // the packet el of flow f reaches the output queues at time t, flying along
  // pts and then into lane f: it joins queue f, or is dropped if the queue is full
  function qEnter(c, el, f, t, pts, ms) {
    var st = c.p.state, q = st.q[f], y = qLaneY(f);
    el._enq = t;
    c.add("q-r" + f, "hit");
    var j = q.length, full = j >= st.cap;
    if (!full) {
      el._due = Math.max(t, st.last[f] + 1e6 / st.rate[f]);
      st.last[f] = el._due;
      q.push(el);   // the slot is taken now, so packets still in flight stack up
      c.text("q-m1", "enq_timestamp = " + fmtNs(t) + "  ·  enq_qdepth = " + j);
      c.add("q-m1", "changed");
    }
    el._flying = true;
    return qFly(c, el, pts.concat([[qSlotX(j), y]]), ms).then(function () {
      el._flying = false;
      c.rm("q-r" + f, "hit");
      if (!full) return qLane(c, f, 160);
      el.classList.add("drop");
      st.drop++;
      c.text("q-drop", "✕ " + st.drop + " dropped: queue " + f + " was full");
      c.show("q-drop");
      return c.tween(600, function (u) {
        qPos(el, qSlotX(j), y + 16 * u);
        el.style.opacity = String(1 - u);
      }).then(function () { el.remove(); });
    });
  }
  // a packet of flow f arrives from Host 0 while port 1 sends its current frame
  function qArrive(c, f, ms) {
    var st = c.p.state;
    st.t = Math.max(st.t, st.busyFrom) + DT;
    var el = qMake(f);
    qPos(el, 96, QY);
    return qEnter(c, el, f, st.t, [[96, QY], [290, QY], [308, qLaneY(f)]], ms);
  }
  function qStagger(c, flows, gap, ms) {
    return Promise.all(flows.map(function (f, i) {
      return c.wait(i * gap).then(function () { return qArrive(c, f, ms); });
    }));
  }

  // the bar under port 1: how much of the current frame is on the wire
  function qWire(c, from, to, ms) {
    var bar = $("q-wire");
    return c.tween(ms, function (t) { bar.setAttribute("width", (WIRE_W * (from + (to - from) * t)).toFixed(1)); });
  }
  function qShowTime(c) { c.text("q-t", "t = " + fmtUs(c.p.state.now) + " µs"); }
  // the frame on the wire has left, so port 1 is free; the frame travels on to
  // Host 1 (in st.flights, while the port goes on)
  function qFinish(c, ms) {
    var st = c.p.state, el = st.wire;
    if (!el) return Promise.resolve();
    return qWire(c, st.wireFrac, 1, 260 * (1 - st.wireFrac)).then(function () {
      st.wire = null;
      st.wireFrac = 0;
      $("q-wire").setAttribute("width", "0");
      c.text("q-st", "free");
      c.rm("q-st", "changed");
      qShowTime(c);
      var fly = qFly(c, el, [[910, QY], [910, 350]], ms || 700).then(function () { qDeliver(c, el); });
      st.flights.push(fly.catch(noop));
    });
  }
  // the highest queue whose head packet is due at time now
  function qPick(st) {
    for (var k = 7; k >= 0; k--) {
      var q = st.q[k];
      if (q.length && q[0]._due <= st.now + 1e-9) return k;
    }
    return -1;
  }
  function qNextDue(st) {
    var next = Infinity;
    st.q.forEach(function (q) { if (q.length) next = Math.min(next, q[0]._due); });
    return next;
  }
  function qDeliver(c, el) {
    var st = c.p.state, f = el._f;
    el.remove();
    if (!f) return;
    st.cnt[f]++;
    c.text("q-c" + f, String(st.cnt[f]));
    c.add("q-c" + f, "changed");
  }
  function qWaiting(c) {
    var st = c.p.state;
    [1, 2].forEach(function (k) {
      var q = st.q[k];
      if (q.length) c.text("q-w" + k, "waiting " + fmtUs(st.now - q[0]._enq) + " µs");
    });
  }
  // port 1 is free: it takes the head of the highest due queue (waiting for
  // the earliest due time if no head is due yet); returns the packet or null
  function qTake(c) {
    var st = c.p.state;
    qWaiting(c);
    var k = qPick(st);
    if (k < 0) {
      var next = qNextDue(st);
      if (next === Infinity) return null;
      st.now = next;
      qShowTime(c);
      k = qPick(st);
    }
    var held = -1;
    for (var h = 7; h > k; h--) { if (st.q[h].length) { held = h; break; } }
    if (held >= 0) {
      c.text("q-ready", "q" + held + " due at " + fmtUs(st.q[held][0]._due) + " µs");
      c.show("q-ready");
    } else {
      c.hide("q-ready");
    }
    if (k === 1 || k === 2) { c.hide("q-w" + k); c.rm("q-l" + k, "wait"); }
    var el = st.q[k].shift();
    el._k = k;
    c.text("q-m2", "deq_timedelta = " + fmtNs(st.now - el._enq) + "  ·  deq_qdepth = " + st.q[k].length + "  ·  qid = " + k);
    c.add("q-m2", "changed");
    st.busyFrom = st.now;
    st.now += FT;
    c.text("q-st", "sending");
    c.add("q-st", "changed");
    return el;
  }
  // port 1 finishes its frame, takes the next packet and starts to send it
  async function qServe(c) {
    var st = c.p.state;
    await qFinish(c);
    var el = qTake(c);
    if (!el) return;
    var k = el._k, y = qLaneY(k);
    c.add("q-l" + k);
    st.flights.push(qLane(c, k, 320).catch(noop));
    c.add("q-eg");
    await qFly(c, el, [[el._x, y], [606, y], [628, QY], [910, QY]], 900);
    c.rm("q-l" + k);
    c.rm("q-eg");
    st.wire = el;
    await qWire(c, 0, 0.6, 360);
    st.wireFrac = 0.6;
  }
  async function qFlights(c) {
    var st = c.p.state, f = st.flights;
    st.flights = [];
    await Promise.all(f);
    if (c.sig.aborted) throw ABORT;
  }
  async function qServeN(c, n) {
    for (var i = 0; i < n; i++) await qServe(c);
    await qFlights(c);
  }

  // Each step is deterministic, so its end state is simply the step run instantly.
  var chapterQueues = {
    reset: function (c) {
      var st = c.p.state;
      $("q-pkts").textContent = "";
      st.q = []; st.last = []; st.rate = [];
      for (var k = 0; k < 8; k++) { st.q.push([]); st.last.push(-Infinity); st.rate.push(Infinity); }
      st.cnt = [0, 0, 0, 0];
      st.t = 0; st.drop = 0; st.cap = Infinity; st.flights = [];
      // port 1 is sending an earlier frame, from 0 to FT
      st.busyFrom = 0; st.now = FT;
      st.wire = qMake(0);
      qPos(st.wire, 910, QY);
      st.wireFrac = 0.35;
      $("q-wire").setAttribute("width", (WIRE_W * st.wireFrac).toFixed(1));
      c.add("q-st", "changed");
    },
    steps: [
      { // 01 three flows, three priorities
        run: async function (c) {
          lit(c, ["q-h0", "q-ing"]);
          await c.wait(300);
          await qStagger(c, [1, 2, 3], 450, 1500);
          await c.wait(900);
        }
      },
      { // 02 eight queues per port; the queues fill while port 1 is busy
        run: async function (c) {
          lit(c, ["q-tm"]);
          await qStagger(c, [3, 1, 3, 2, 1], 300, 1100);
          await c.wait(1300);
        }
      },
      { // 03 port 1 takes the next packet when it is free, highest ready queue first
        run: async function (c) {
          lit(c, ["q-sch", "q-tx"]);
          await qServeN(c, 4);
          await c.wait(900);
        }
      },
      { // 04 strict priority: queue 3 wins every time the port is free
        run: async function (c) {
          lit(c, ["q-sch"]);
          c.add("q-l2", "wait"); c.add("q-l1", "wait");
          qWaiting(c);
          c.show("q-w2"); c.show("q-w1");
          for (var i = 0; i < 3; i++) {
            await qArrive(c, 3, 800);
            await qServe(c);
          }
          await qFlights(c);
          await c.wait(900);
        }
      },
      { // 05 queue 3 limited to 6 000 pps: one every two frame times
        run: async function (c) {
          lit(c, ["q-sch"]);
          c.p.state.rate[3] = 6000;
          c.show("q-rate");
          await c.wait(500);
          await qStagger(c, [3, 3], 300, 900);
          await qServeN(c, 4);
          c.hide("q-ready");
          await c.wait(900);
        }
      },
      { // 06 tail drop
        run: async function (c) {
          lit(c, ["q-tm"]);
          c.p.state.cap = 6;
          c.show("q-cap");
          await c.wait(500);
          await qStagger(c, [1, 1, 1, 1, 1], 260, 1000);
          await c.wait(1300);
        }
      },
      { // 07 dequeue metadata, egress and deparser, the frame on the wire
        run: async function (c) {
          var st = c.p.state;
          lit(c, ["q-sch", "q-tx"]);
          await qFinish(c);
          await qFlights(c);
          var el = qTake(c);
          if (!el) return;
          var k = el._k, y = qLaneY(k);
          c.add("q-l" + k);
          await Promise.all([qLane(c, k, 320), qFly(c, el, [[el._x, y], [606, y], [628, QY], [821, QY]], 1100)]);
          c.rm("q-l" + k);
          lit(c, ["q-eg", "q-meta"]);
          await c.wait(1000);
          await qFly(c, el, [[821, QY], [910, QY]], 600);
          lit(c, ["q-tx"]);
          st.wire = el;
          await qWire(c, 0, 1, 900);
          st.wireFrac = 1;
          c.add("q-link");
          await qFinish(c, 800);
          await qFlights(c);
          lit(c, ["q-h1"]);
          await c.wait(900);
          // port 1 is free and q1 still holds packets: it takes the next one
          lit(c, ["q-sch"]);
          await qServe(c);
          await c.wait(900);
        }
      },
      { // 08 SwitchRate 40 000 pps: the pipeline takes one packet per 25 µs; all three
        // pass it before port 1 ends its frame, so the port rightly stays busy
        run: async function (c) {
          var st = c.p.state, flows = [2, 3, 1], els = [], gap = 25;
          lit(c, ["q-ing"]);
          c.add("q-in", "on-amber");
          c.text("q-inl", "pipeline: 1 per 25 µs");
          c.add("q-inl", "changed");
          await c.wait(500);
          var t0 = Math.max(st.t, st.busyFrom) + DT;
          flows.forEach(function (f, i) {
            var el = qMake(f);
            el._arr = t0 + i * DT;
            qPos(el, 96, QY);
            els.push(el);
          });
          st.t = t0 + 2 * DT;
          // the first finds the pipeline idle and passes at once; the others wait
          var first = qEnter(c, els[0], 2, els[0]._arr, [[96, QY], [290, QY], [308, qLaneY(2)]], 1300);
          first.catch(noop);   // awaited below; a jump to another step may abort it before
          await c.wait(350);
          await Promise.all([
            qFly(c, els[1], [[96, QY], [qInX(0), QY]], 700),
            c.wait(250).then(function () { return qFly(c, els[2], [[96, QY], [qInX(1), QY]], 650); })
          ]);
          await first;
          for (var i = 1; i < 3; i++) {
            await c.wait(700);
            var el = els[i], f = flows[i], tIn = t0 + i * gap;
            st.t = Math.max(st.t, tIn);
            var moves = [qEnter(c, el, f, tIn, [[el._x, QY], [290, QY], [308, qLaneY(f)]], 1000)];
            if (i === 1) moves.push(qFly(c, els[2], [[els[2]._x, QY], [qInX(0), QY]], 300));
            await Promise.all(moves);
          }
          await c.wait(1300);
        }
      }
    ]
  };
  chapterQueues.steps.forEach(function (s) { s.after = s.run; });

  // ======================================================================
  // Chapter 4: a PIFO in place of the priority queues
  // P4PifoScheduler (doc/switch.md, "PIFOs"): the switch reads the rank from
  // the user metadata when the packet enters the queue; the port sends the
  // smallest rank first, equal ranks in the order they came; a full PIFO
  // drops the largest rank (DropPolicy LargestRank). The ranks are those of
  // start-time fair queueing for packets of one size and equal weights:
  // rank = max(V, finish of the flow), finish = rank + 1, and V becomes the
  // rank of the packet that leaves.
  // ======================================================================
  var PY = 270;                                               // the PIFO's lane
  function pSlotX(j) { return 674 - j * 26; }                 // j-th packet from the head
  function pMake(f, rank) {
    var g = document.createElementNS(SVGNS, "g");
    g.setAttribute("class", "qp f" + f);
    var r = document.createElementNS(SVGNS, "rect");
    [["x", "-8.5"], ["y", "-6"], ["width", "17"], ["height", "12"], ["rx", "3"]].forEach(function (a) { r.setAttribute(a[0], a[1]); });
    var t = document.createElementNS(SVGNS, "text");
    t.setAttribute("y", "3");
    t.setAttribute("text-anchor", "middle");
    t.textContent = String(rank);
    var tag = document.createElementNS(SVGNS, "text");      // the flow, so it never depends on colour alone
    tag.setAttribute("class", "qf");
    tag.setAttribute("y", "-9");
    tag.setAttribute("text-anchor", "middle");
    tag.textContent = "f" + f;
    g.appendChild(r);
    g.appendChild(t);
    g.appendChild(tag);
    g._f = f;
    g._rank = rank;
    $("p-pkts").appendChild(g);
    return g;
  }
  // slide the packets in the PIFO to their slots (packets still flying in keep flying)
  function pLane(c, ms) {
    var items = [];
    c.p.state.pifo.forEach(function (el, j) {
      if (!el._flying) items.push({ el: el, from: el._x, to: pSlotX(j) });
    });
    return c.tween(ms, function (t) {
      items.forEach(function (it) { qPos(it.el, it.from + (it.to - it.from) * t, PY); });
    });
  }
  function pDropEl(c, el, why) {
    var st = c.p.state, x = el._x;
    el.classList.add("drop");
    st.drop++;
    c.text("p-drop", "✕ " + st.drop + " dropped: " + why);
    c.show("p-drop");
    return c.tween(600, function (u) {
      qPos(el, x, PY + 18 * u);
      el.style.opacity = String(1 - u);
    }).then(function () { el.remove(); });
  }
  // a packet of flow f: the ingress gives it a rank, and it goes into the PIFO
  function pArrive(c, f, ms) {
    var st = c.p.state, q = st.pifo;
    var rank = Math.max(st.V, st.F[f]);
    st.F[f] = rank + 1;
    c.text("p-f" + f, "flow " + f + " finish = " + st.F[f]);
    c.add("p-r" + f, "hit");
    c.text("p-m1", "meta.rank = " + rank + "   (flow " + f + ")");
    c.add("p-m1", "changed");
    var el = pMake(f, rank), victim = null, dropArriving = false;
    qPos(el, 96, PY);
    if (q.length >= st.cap) {
      if (rank < q[q.length - 1]._rank) victim = q.pop();   // LargestRank
      else dropArriving = true;
    }
    var j = q.length;
    for (var k = 0; k < q.length; k++) { if (q[k]._rank > rank) { j = k; break; } }
    if (!dropArriving) q.splice(j, 0, el);
    el._flying = true;
    var moves = [pLane(c, 300)];
    if (victim) moves.push(pDropEl(c, victim, "rank " + victim._rank + " of flow " + victim._f + ", the largest"));
    var dest = dropArriving ? pSlotX(q.length) : pSlotX(j);
    moves.push(qFly(c, el, [[96, PY], [330, PY], [352, PY], [dest, PY]], ms).then(function () {
      el._flying = false;
      c.rm("p-r" + f, "hit");
      if (dropArriving) return pDropEl(c, el, "rank " + rank + ", the largest");
      return pLane(c, 160);
    }));
    return Promise.all(moves);
  }
  function pStagger(c, flows, gap, ms) {
    return Promise.all(flows.map(function (f, i) {
      return c.wait(i * gap).then(function () { return pArrive(c, f, ms); });
    }));
  }
  // the port has sent its frame and takes the head of the PIFO
  async function pServe(c) {
    var st = c.p.state, el = st.pifo.shift();
    if (!el) return;
    st.V = el._rank;
    c.text("p-v", "virtual time V = " + st.V);
    c.add("p-v", "changed");
    c.add("p-port");
    var lane = pLane(c, 320);
    var fly = qFly(c, el, [[el._x, PY], [700, PY], [758, PY]], 600).then(function () {
      return qFly(c, el, [[758, PY], [830, PY]], 400);
    }).then(function () {
      el.remove();
      st.cnt[el._f]++;
      c.text("p-c" + el._f, "flow " + el._f + ": " + st.cnt[el._f]);
      c.add("p-c" + el._f, "changed");
    });
    st.flights.push(lane.catch(noop), fly.catch(noop));
    await c.wait(700);
    c.rm("p-port");
  }
  async function pServeN(c, n) {
    var st = c.p.state;
    for (var i = 0; i < n; i++) await pServe(c);
    var f = st.flights;
    st.flights = [];
    await Promise.all(f);
    if (c.sig.aborted) throw ABORT;
  }

  // Each step is deterministic, so its end state is simply the step run instantly.
  var chapterPifo = {
    reset: function (c) {
      var st = c.p.state;
      $("p-pkts").textContent = "";
      st.pifo = []; st.F = [0, 0, 0, 0]; st.V = 0; st.cap = Infinity;
      st.drop = 0; st.cnt = [0, 0, 0, 0]; st.flights = [];
    },
    steps: [
      { // 01 the ingress computes a rank
        run: async function (c) {
          lit(c, ["p-h0", "p-ing"]);
          await c.wait(300);
          await pArrive(c, 1, 1400);
          await c.wait(900);
        }
      },
      { // 02 push in by rank: flow 1's burst, then flows 2 and 3 with rank 0
        run: async function (c) {
          lit(c, ["p-pifo"]);
          await pStagger(c, [1, 1, 1], 380, 1100);
          await c.wait(300);
          await pStagger(c, [2, 3], 600, 1300);
          await c.wait(1100);
        }
      },
      { // 03 the smallest rank leaves first
        run: async function (c) {
          lit(c, ["p-port"]);
          await pServeN(c, 3);
          await c.wait(800);
        }
      },
      { // 04 fair queueing: the flows take turns
        run: async function (c) {
          lit(c, ["p-ing", "p-pifo"]);
          await pStagger(c, [2, 3], 400, 1100);
          await pServeN(c, 3);
          await c.wait(900);
        }
      },
      { // 05 a full PIFO drops the largest rank
        run: async function (c) {
          lit(c, ["p-pifo"]);
          c.p.state.cap = 6;
          c.show("p-cap");
          await c.wait(400);
          await pStagger(c, [1, 1, 1, 1], 300, 1000);
          await c.wait(300);
          await pArrive(c, 2, 1100);
          await pArrive(c, 3, 1100);
          await c.wait(1100);
        }
      }
    ]
  };
  chapterPifo.steps.forEach(function (s) { s.after = s.run; });

  // ======================================================================
  // Chapter 4, trees of PIFOs: P4PifoTreeScheduler (doc/switch.md, "PIFO
  // trees"; utils/p4-pifo-tree.h) with Tree=root(a(a1,a2),b). A packet enters
  // its leaf with the rank of the leaf's level, and at the same time each node
  // above gets a reference to its child on the path, with the rank of its own
  // level; of equal ranks, the earlier element goes first. The port pops the
  // root's smallest reference, then the smallest element of the node that it
  // names, down to a leaf, whose head leaves. The ranks are those of hpfq.p4
  // for packets of one size and equal weights: rank0 = max(V0, finish of the
  // class), rank1 = max(V of the class, finish of the flow), rank2 = rank1,
  // and each finish becomes rank + 1; the egress moves V0 and V of the class
  // up to deq_rank0 and deq_rank1, the ranks that the levels gave out.
  // ======================================================================
  var TN = {
    root: { head: 716, y: 122, bot: [600, 142] },
    a: { head: 606, y: 240, top: [505, 196], bot: [505, 264], parent: "root" },
    b: { head: 876, y: 240, top: [780, 196], parent: "root", leaf: 2 },
    a1: { head: 486, y: 366, top: [425, 322], parent: "a", leaf: 0 },
    a2: { head: 676, y: 366, top: [615, 322], parent: "a", leaf: 1 }
  };
  var TF = [null,
    { name: "A1", cls: "a", leaf: "a1" },
    { name: "A2", cls: "a", leaf: "a2" },
    { name: "B1", cls: "b", leaf: "b" }];
  var T_Y = 296;                                              // from the hosts through the ingress
  var T_IN = { a1: [[330, T_Y], [330, 366]], a2: [[520, T_Y], [520, 366]], b: [[646, T_Y], [646, 240]] };
  var T_OUT = { a1: [[500, 366], [500, 400], [924, 400]], a2: [[690, 366], [690, 400], [924, 400]], b: [[924, 240]] };
  function tSlotX(n, j) { return TN[n].head - j * 24; }      // j-th element from the head
  function tStripX(k) { return 478 + k * 26; }                // k-th packet at Host 3
  // a packet (cls "qp fN") or a reference (cls "tref c-<child>") with its rank and a tag above
  function tElem(cls, rank, tag) {
    var g = document.createElementNS(SVGNS, "g");
    g.setAttribute("class", cls);
    var r = document.createElementNS(SVGNS, "rect");
    [["x", "-8.5"], ["y", "-6"], ["width", "17"], ["height", "12"], ["rx", "3"]].forEach(function (a) { r.setAttribute(a[0], a[1]); });
    var t = document.createElementNS(SVGNS, "text");
    t.setAttribute("y", "3");
    t.setAttribute("text-anchor", "middle");
    t.textContent = String(rank);
    var tg = document.createElementNS(SVGNS, "text");
    tg.setAttribute("class", "qf");
    tg.setAttribute("y", "-9");
    tg.setAttribute("text-anchor", "middle");
    tg.textContent = tag;
    g.appendChild(r);
    g.appendChild(t);
    g.appendChild(tg);
    g._rank = rank;
    $("tr-pkts").appendChild(g);
    return g;
  }
  // node n's PIFO takes el after every element whose rank is not larger
  function tInsert(c, n, el) {
    var q = c.p.state.nodes[n], j = q.length;
    for (var k = 0; k < q.length; k++) { if (q[k]._rank > el._rank) { j = k; break; } }
    q.splice(j, 0, el);
  }
  // the slot of el in node n; a reference that has not risen yet takes no slot
  function tIndex(c, n, el) {
    var q = c.p.state.nodes[n], j = 0;
    for (var k = 0; k < q.length && q[k] !== el; k++) { if (!q[k]._hidden) j++; }
    return j;
  }
  function tLane(c, n, ms) {
    var y = TN[n].y, items = [], j = 0;
    c.p.state.nodes[n].forEach(function (el) {
      if (el._hidden) return;
      if (!el._flying) items.push({ el: el, from: el._x, to: tSlotX(n, j) });
      j++;
    });
    return c.tween(ms, function (t) {
      items.forEach(function (it) { qPos(it.el, it.from + (it.to - it.from) * t, y); });
    });
  }
  function tClear(c) {
    Array.prototype.forEach.call(c.p.svg.querySelectorAll(".box.on, .wire.on"), function (el) { el.classList.remove("on"); });
  }
  // the reference to node ch rises along the edge into the PIFO of ch's parent
  function tRise(c, ref, ch, ms) {
    var p = TN[ch].parent, edge = "tr-e-" + ch;
    ref._hidden = false;
    qPos(ref, TN[ch].top[0], TN[ch].top[1]);
    ref.style.opacity = "";
    c.add(edge, "on-violet");
    var dest = tSlotX(p, tIndex(c, p, ref));
    return Promise.all([
      tLane(c, p, 300),
      qFly(c, ref, [TN[ch].top, TN[p].bot, [dest, TN[p].y]], ms)
    ]).then(function () {
      ref._flying = false;
      c.rm(edge, "on-violet");
      return tLane(c, p, 160);
    });
  }
  // a packet of flow f: the ingress writes its leaf and ranks, the packet enters
  // its leaf, and the references to its path enter the nodes above (they rise
  // one after the other in the picture; the PIFOs take them at once)
  function tArrive(c, f, ms) {
    var st = c.p.state, F = TF[f], cls = F.cls, leaf = F.leaf;
    var r0 = Math.max(st.V0, st.cf[cls]);
    st.cf[cls] = r0 + 1;
    var r1 = Math.max(st.V[cls], st.ff[f]);
    st.ff[f] = r1 + 1;
    c.text("tr-c" + cls, "class " + cls + " finish = " + st.cf[cls]);
    c.text("tr-f" + f, F.name + " finish = " + st.ff[f]);
    c.add("tr-rc" + cls, "hit");
    c.add("tr-r" + f, "hit");
    c.text("tr-m1", "meta.leaf = " + TN[leaf].leaf + "   (" + leaf + ", flow " + F.name + ")");
    c.text("tr-m2", "rank0 = " + r0 + "  rank1 = " + r1 + "  rank2 = " + (cls === "a" ? r1 : r1 + " (unused)"));
    c.add("tr-m1", "changed");
    c.add("tr-m2", "changed");
    // the leaf orders by the rank of its level: rank2 in a1 and a2, rank1 in b; both are r1
    var pkt = tElem("qp f" + f, r1, F.name);
    pkt._f = f;
    pkt._flying = true;
    tInsert(c, leaf, pkt);
    var refs = [];
    if (cls === "a") refs.push({ el: tElem("tref c-" + leaf, r1, "→" + leaf), ch: leaf });
    refs.push({ el: tElem("tref c-" + cls, r0, "→" + cls), ch: cls });
    refs.forEach(function (r) {
      r.el._child = r.ch;
      r.el._flying = true;
      r.el._hidden = true;
      r.el.style.opacity = "0";
      tInsert(c, TN[r.ch].parent, r.el);
    });
    qPos(pkt, 96, T_Y);
    var dest = tSlotX(leaf, tIndex(c, leaf, pkt));
    var pts = [[96, T_Y]].concat(T_IN[leaf], [[dest, TN[leaf].y]]);
    return Promise.all([tLane(c, leaf, 300), qFly(c, pkt, pts, ms)]).then(function () {
      pkt._flying = false;
      c.rm("tr-r" + f, "hit");
      c.rm("tr-rc" + cls, "hit");
      return tLane(c, leaf, 160);
    }).then(function () {
      return refs.reduce(function (chain, r) {
        return chain.then(function () { return tRise(c, r.el, r.ch, 650); });
      }, Promise.resolve());
    });
  }
  function tStagger(c, flows, gap, ms) {
    return Promise.all(flows.map(function (f, i) {
      return c.wait(i * gap).then(function () { return tArrive(c, f, ms); });
    }));
  }
  // the head el of node n is given out: it lights up and fades, and the PIFO moves up
  function tPop(c, el, n) {
    el.classList.add("pop");
    var x = el._x, y = el._y;
    return c.wait(280).then(function () {
      return Promise.all([
        c.tween(280, function (u) { qPos(el, x, y - 10 * u); el.style.opacity = String(1 - u); }),
        tLane(c, n, 300)
      ]);
    }).then(function () { el.remove(); });
  }
  // port 3 can send: from the root down to a leaf, whose head leaves for Host 3
  async function tServe(c) {
    var st = c.p.state, N = st.nodes;
    tClear(c);
    c.add("tr-port");
    c.add("tr-root");
    var ref0 = N.root.shift(), ch = ref0._child, deq0 = ref0._rank, deq1, leaf = ch;
    c.add("tr-e-" + ch);
    await tPop(c, ref0, "root");
    if (ch === "a") {
      c.add("tr-a");
      var ref1 = N.a.shift();
      leaf = ref1._child;
      deq1 = ref1._rank;
      c.add("tr-e-" + leaf);
      await tPop(c, ref1, "a");
    }
    var pkt = N[leaf].shift();
    if (ch !== "a") deq1 = pkt._rank;                         // b is a leaf at level 1
    c.add("tr-" + leaf);
    pkt.classList.add("pop");
    var F = TF[pkt._f];
    // the egress: the virtual times follow the ranks that the levels gave out
    st.V0 = Math.max(st.V0, deq0);
    st.V[F.cls] = Math.max(st.V[F.cls], deq1);
    c.text("tr-v0", "V0 = " + st.V0);
    c.text("tr-v1", "V a = " + st.V.a + " · V b = " + st.V.b);
    c.text("tr-m3", "deq_rank0 = " + deq0 + "  deq_rank1 = " + deq1 + "   (" + F.name + " leaves)");
    c.add("tr-m3", "changed");
    var xk = tStripX(st.out++);
    var pts = [[pkt._x, pkt._y]].concat(T_OUT[leaf], [[924, 66], [xk, 66], [xk, 45]]);
    var lane = tLane(c, leaf, 320);
    var fly = qFly(c, pkt, pts, 1100).then(function () {
      pkt.classList.remove("pop");
      pkt.querySelector("text:not(.qf)").textContent = "";
      st.cnt[pkt._f]++;
      c.text("tr-cnt", "A1 " + st.cnt[1] + " · A2 " + st.cnt[2] + " · B1 " + st.cnt[3]);
      c.add("tr-cnt", "changed");
    });
    st.flights.push(lane.catch(noop), fly.catch(noop));
    await c.wait(450);
  }
  async function tServeN(c, n) {
    var st = c.p.state;
    for (var i = 0; i < n; i++) await tServe(c);
    var f = st.flights;
    st.flights = [];
    await Promise.all(f);
    if (c.sig.aborted) throw ABORT;
  }

  // Each step is deterministic, so its end state is simply the step run instantly.
  var chapterTree = {
    reset: function (c) {
      var st = c.p.state;
      $("tr-pkts").textContent = "";
      st.nodes = { root: [], a: [], b: [], a1: [], a2: [] };
      st.V0 = 0; st.V = { a: 0, b: 0 }; st.cf = { a: 0, b: 0 }; st.ff = [0, 0, 0, 0];
      st.cnt = [0, 0, 0, 0]; st.out = 0; st.flights = [];
    },
    steps: [
      { // 01 the shape: the root, the classes, the leaves
        run: async function (c) {
          tClear(c);
          var order = [["tr-root"], ["tr-e-a", "tr-e-b"], ["tr-a", "tr-b"], ["tr-e-a1", "tr-e-a2"], ["tr-a1", "tr-a2"]];
          for (var k = 0; k < order.length; k++) {
            order[k].forEach(function (id) { c.add(id); });
            await c.wait(380);
          }
          await c.wait(1400);
        }
      },
      { // 02 one packet of A1: its leaf, and a reference per level above
        run: async function (c) {
          tClear(c);
          c.add("tr-ing");
          await c.wait(300);
          await tArrive(c, 1, 1500);
          await c.wait(1000);
        }
      },
      { // 03 A1's burst, then A2 and B1: each node pushes in by rank
        run: async function (c) {
          tClear(c);
          c.add("tr-ing");
          await tStagger(c, [1, 1, 2, 3, 3], 420, 1300);
          await c.wait(1200);
        }
      },
      { // 04 the root gives out a, a gives out a1, a1's head leaves
        run: async function (c) {
          await tServeN(c, 1);
          await c.wait(1400);
        }
      },
      { // 05 b, then a: the reference of A1's packet lets A2's packet out, then b
        run: async function (c) {
          await tServe(c);
          await tServe(c);
          c.text("tr-note", "root gave out a · 1 (A1's reference), node a gave out a2 · 0: A2's packet leaves");
          c.show("tr-note");
          await tServeN(c, 1);
          await c.wait(1800);
        }
      },
      { // 06 A2 and B1 send more: classes and flows take turns
        run: async function (c) {
          c.hide("tr-note");
          tClear(c);
          c.add("tr-ing");
          await tStagger(c, [3, 2, 3, 2, 3], 360, 1200);
          await tServeN(c, 7);
          await c.wait(1600);
        }
      }
    ]
  };
  chapterTree.steps.forEach(function (s) { s.after = s.run; });

  // ======================================================================
  // Chapter 4, beyond one PIFO (tabs B to D): shared helpers. A port sends one
  // packet per frame time (a slot); the walkthroughs step slot by slot.
  // ======================================================================
  // a packet or a reference in group gid: cls "qp fN", "qp rk", "qp idle" or "tref c-x"
  function mkEl(gid, cls, text, tag) {
    var g = document.createElementNS(SVGNS, "g");
    g.setAttribute("class", cls);
    var r = document.createElementNS(SVGNS, "rect");
    [["x", "-8.5"], ["y", "-6"], ["width", "17"], ["height", "12"], ["rx", "3"]].forEach(function (a) { r.setAttribute(a[0], a[1]); });
    g.appendChild(r);
    var t = document.createElementNS(SVGNS, "text");
    t.setAttribute("y", "3");
    t.setAttribute("text-anchor", "middle");
    t.textContent = text === undefined || text === null ? "" : String(text);
    g.appendChild(t);
    if (tag) {
      var tg = document.createElementNS(SVGNS, "text");
      tg.setAttribute("class", "qf");
      tg.setAttribute("y", "-9");
      tg.setAttribute("text-anchor", "middle");
      tg.textContent = tag;
      g.appendChild(tg);
    }
    $(gid).appendChild(g);
    return g;
  }
  // a PIFO (by rank, equal ranks in the order they came) or a FIFO, drawn as a lane:
  // the head at x head, the others dx apart; beyond max they are not drawn
  function Lane(head, y, dx, max, fifo) { return { q: [], head: head, y: y, dx: dx, max: max, fifo: !!fifo }; }
  function lnInsert(L, el) {
    var j = L.q.length;
    if (!L.fifo) { for (var k = 0; k < L.q.length; k++) { if (L.q[k]._rank > el._rank) { j = k; break; } } }
    L.q.splice(j, 0, el);
    return j;
  }
  function lnSlot(L, j) { return L.head - Math.min(j, L.max) * L.dx; }
  function lnSlide(c, L, ms) {
    var items = [];
    L.q.forEach(function (el, j) {
      if (el._flying) return;
      el.style.opacity = j < L.max ? "" : "0";
      items.push({ el: el, from: el._x === undefined ? lnSlot(L, j) : el._x, to: lnSlot(L, j) });
    });
    return c.tween(ms, function (t) {
      items.forEach(function (it) { qPos(it.el, it.from + (it.to - it.from) * t, L.y); });
    });
  }
  // el enters lane L from x fromX and slides to its place
  function lnEnter(c, L, el, fromX, ms) {
    var j = lnInsert(L, el), to = lnSlot(L, j);
    el._flying = true;
    qPos(el, fromX, L.y);
    if (j >= L.max) el.style.opacity = "0";
    return Promise.all([
      lnSlide(c, L, 260),
      c.tween(ms, function (t) { qPos(el, fromX + (to - fromX) * t, L.y); })
    ]).then(function () { el._flying = false; return lnSlide(c, L, 120); });
  }
  // el appears in its place in lane L (a reference that a node takes)
  function lnAppear(c, L, el, ms) {
    var j = lnInsert(L, el);
    el._flying = true;
    qPos(el, lnSlot(L, j), L.y);
    el.style.opacity = "0";
    var show = j < L.max;
    return Promise.all([
      lnSlide(c, L, 260),
      c.tween(ms, function (t) { el.style.opacity = show ? String(t) : "0"; })
    ]).then(function () { el._flying = false; return lnSlide(c, L, 120); });
  }
  // a reference given out: it lights up and fades
  function popOut(c, el) {
    el.classList.add("pop");
    var x = el._x, y = el._y;
    return c.wait(200).then(function () {
      return c.tween(240, function (u) { qPos(el, x, y - 10 * u); el.style.opacity = String(1 - u); });
    }).then(function () { el.remove(); });
  }
  // what a port sent, newest at x: el flies along pts into the newest place, the others move left
  function Ribbon(x, y, dx, n) { return { cells: [], x: x, y: y, dx: dx, n: n }; }
  function rbPush(c, R, el, pts, ms) {
    var old = R.cells.map(function (o) { return { el: o, from: o._x }; });
    R.cells.push(el);
    var gone = R.cells.length > R.n ? R.cells.shift() : null;
    return Promise.all([
      c.tween(220, function (t) {
        old.forEach(function (o) { qPos(o.el, o.from - R.dx * t, R.y); });
        if (gone) gone.style.opacity = String(1 - t);
      }).then(function () { if (gone) gone.remove(); }),
      qFly(c, el, pts.concat([[R.x, R.y]]), ms)
    ]);
  }
  // shares of counts, as bars (each right after its background) and percentages
  function setShares(c, counts, rows) {
    var total = 0;
    rows.forEach(function (r) { total += counts[r[0]]; });
    rows.forEach(function (r) {
      var f = total ? counts[r[0]] / total : 0, bar = $(r[1]);
      bar.setAttribute("width", (f * +bar.previousElementSibling.getAttribute("width")).toFixed(1));
      c.text(r[2], total ? Math.round(f * 100) + " %" : "–");
    });
  }
  function resetBars(svg) {
    Array.prototype.forEach.call(svg.querySelectorAll(".bar"), function (b) { b.setAttribute("width", "0"); });
  }

  // ======================================================================
  // Tab B: one PIFO with the ranks of stfq.p4 (weights 1:1:2), next to the
  // tree root(a(a1,a2),b) with the ranks of hpfq.p4, as in p4-pifo-hpfq. The
  // three flows send more than their share, so each keeps packets waiting:
  // when a packet of a flow leaves, the flow's next one arrives. One PIFO:
  // rank = max(V, finish of the flow), finish = rank + cost (A1 and A2 2,
  // B1 1), V = the rank of the packet that leaves. The tree: as in tab A.
  // Ranks are in frame lengths (stfq.p4 adds length x cost), the tree's in two
  // (hpfq.p4 has the cost 2 at both levels).
  // ======================================================================
  var HV_COST = [0, 2, 2, 1];
  var HV_EXIT = { a1: 241, a2: 424, b: 606 };                 // from a leaf down to the bus to port 3
  function hvText(c) {
    var st = c.p.state;
    c.text("hv-ff", "finish: A1 " + st.F[1] + " · A2 " + st.F[2] + " · B1 " + st.F[3] + " · V = " + st.V);
    c.text("hv-tf", "finish: a " + st.cf.a + " · b " + st.cf.b + " · A1 " + st.ff[1] + " · A2 " + st.ff[2] +
      " · B1 " + st.ff[3] + " · V0 = " + st.V0 + " · V a = " + st.Vc.a);
  }
  function hvFlatArrive(c, f, ms) {
    var st = c.p.state, rank = Math.max(st.V, st.F[f]);
    st.F[f] = rank + HV_COST[f];
    var el = mkEl("hv-pkts", "qp f" + f, rank, TF[f].name);
    el._f = f;
    el._rank = rank;
    return lnEnter(c, st.flat, el, 36, ms);
  }
  function hvTreeArrive(c, f, ms) {
    var st = c.p.state, F = TF[f], cls = F.cls, T = st.T;
    var r0 = Math.max(st.V0, st.cf[cls]);
    st.cf[cls] = r0 + 1;
    var r1 = Math.max(st.Vc[cls], st.ff[f]);
    st.ff[f] = r1 + 1;
    var pkt = mkEl("hv-pkts", "qp f" + f, r1, F.name);
    pkt._f = f;
    pkt._rank = r1;
    var moves = [lnEnter(c, T[F.leaf], pkt, T[F.leaf].head - 150, ms)];
    if (cls === "a") {
      var ra = mkEl("hv-pkts", "tref c-" + F.leaf, r1, "→" + F.leaf);
      ra._rank = r1;
      ra._child = F.leaf;
      moves.push(lnAppear(c, T.a, ra, ms));
    }
    var r = mkEl("hv-pkts", "tref c-" + cls, r0, "→" + cls);
    r._rank = r0;
    r._child = cls;
    moves.push(lnAppear(c, T.root, r, ms));
    return Promise.all(moves);
  }
  // the port sends the head of the PIFO: { f: its flow, done: when it reached Host 3 }
  function hvFlatServe(c, ms) {
    var st = c.p.state, el = st.flat.q.shift();
    if (!el) return { f: 0, done: Promise.resolve() };
    st.V = el._rank;
    c.add("hv-p1");
    return { f: el._f, done: Promise.all([
      lnSlide(c, st.flat, 300),
      rbPush(c, st.R[0], el, [[el._x, 162], [658, 162]], ms)
    ]).then(function () {
      el.querySelector("text:not(.qf)").textContent = "";
      c.rm("hv-p1");
    }) };
  }
  // from the root down to a leaf, whose head leaves: { f, done } as above
  function hvTreeServe(c, ms) {
    var st = c.p.state, T = st.T, ref0 = T.root.q.shift();
    if (!ref0) return { f: 0, done: Promise.resolve() };
    var deq0 = ref0._rank, leaf = ref0._child, deq1;
    var moves = [popOut(c, ref0), lnSlide(c, T.root, 300)];
    if (leaf === "a") {
      var ref1 = T.a.q.shift();
      leaf = ref1._child;
      deq1 = ref1._rank;
      moves.push(popOut(c, ref1), lnSlide(c, T.a, 300));
    }
    var pkt = T[leaf].q.shift();
    if (deq1 === undefined) deq1 = pkt._rank;                 // b is a leaf at level 1
    var cls = TF[pkt._f].cls;
    st.V0 = Math.max(st.V0, deq0);                            // the egress, from DequeueRankFields
    st.Vc[cls] = Math.max(st.Vc[cls], deq1);
    c.add("hv-p2");
    var x = HV_EXIT[leaf];
    moves.push(lnSlide(c, T[leaf], 300),
      rbPush(c, st.R[1], pkt, [[pkt._x, 383], [x, 383], [x, 418], [618, 418], [618, 398], [658, 398]], ms));
    return { f: pkt._f, done: Promise.all(moves).then(function () {
      pkt.querySelector("text:not(.qf)").textContent = "";
      c.rm("hv-p2");
    }) };
  }
  var HV_ROWS = [
    [[1, "hv-b1-1", "hv-p1-1"], [2, "hv-b1-2", "hv-p1-2"], [3, "hv-b1-3", "hv-p1-3"]],
    [[1, "hv-b2-1", "hv-p2-1"], [2, "hv-b2-2", "hv-p2-2"], [3, "hv-b2-3", "hv-p2-3"]]];
  function hvLeft(st, row) {                                  // packets of A1 still in the switch
    return row === 0 ? st.flat.q.some(function (el) { return el._f === 1; }) : st.T.a1.q.length > 0;
  }
  // one slot: each port sends its next packet, and that packet's flow sends its next one
  async function hvSlot(c, ms) {
    var st = c.p.state;
    var sent = [hvFlatServe(c, ms), hvTreeServe(c, ms)];
    hvText(c);
    var moves = sent.map(function (s) { return s.done; });
    sent.forEach(function (s, row) {
      if (s.f && st.on[s.f]) {
        moves.push(c.wait(ms * 0.3).then(function () {
          var p = row === 0 ? hvFlatArrive(c, s.f, ms * 0.6) : hvTreeArrive(c, s.f, ms * 0.6);
          hvText(c);
          return p;
        }));
      }
    });
    await Promise.all(moves);
    sent.forEach(function (s, row) { if (s.f) st.cnt[row][s.f]++; });
    // A1's last packet has left both switches: both count from here, at once
    if (!st.on[1] && !st.clean && !hvLeft(st, 0) && !hvLeft(st, 1)) {
      st.clean = true;
      st.cnt = [[0, 0, 0, 0], [0, 0, 0, 0]];
      c.text("hv-s1", "without A1");
      c.text("hv-s2", "without A1");
    }
    HV_ROWS.forEach(function (rows, row) { setShares(c, st.cnt[row], rows); });
  }
  async function hvSlots(c, n, ms) {
    for (var i = 0; i < n; i++) await hvSlot(c, ms);
  }

  var chapterHpfq = {
    reset: function (c) {
      var st = c.p.state;
      $("hv-pkts").textContent = "";
      resetBars(c.p.svg);
      st.flat = Lane(586, 162, 24, 23);
      st.T = { root: Lane(586, 307, 24, 22), a: Lane(586, 341, 24, 22),
        a1: Lane(222, 383, 24, 7), a2: Lane(406, 383, 24, 7), b: Lane(588, 383, 24, 7) };
      st.F = [0, 0, 0, 0]; st.V = 0;
      st.cf = { a: 0, b: 0 }; st.ff = [0, 0, 0, 0]; st.V0 = 0; st.Vc = { a: 0, b: 0 };
      st.on = [false, true, true, true];
      st.clean = false;
      st.cnt = [[0, 0, 0, 0], [0, 0, 0, 0]];
      st.R = [Ribbon(928, 162, 18, 12), Ribbon(928, 398, 18, 12)];
    },
    steps: [
      { // 01 the two switches fill up: four packets per flow in the PIFO, three per leaf in the tree
        run: async function (c) {
          lit(c, ["hv-flat", "hv-tree"]);
          for (var k = 0; k < 4; k++) {
            var moves = [];
            for (var f = 1; f <= 3; f++) {
              moves.push(hvFlatArrive(c, f, 500));
              if (k < 3) moves.push(hvTreeArrive(c, f, 500));
            }
            hvText(c);
            await Promise.all(moves);
            await c.wait(250);
          }
          await c.wait(1200);
        }
      },
      { // 02 all three send: 25 : 25 : 50 in both
        run: async function (c) {
          lit(c, ["hv-o1", "hv-o2"]);
          c.text("hv-s1", "all three send");
          c.text("hv-s2", "all three send");
          await hvSlots(c, 12, 640);
          await c.wait(1200);
        }
      },
      { // 03 A1 stops: its waiting packets leave, then one PIFO gives 1:2, the tree 1:1
        run: async function (c) {
          var st = c.p.state;
          st.on[1] = false;
          st.cnt = [[0, 0, 0, 0], [0, 0, 0, 0]];
          c.text("hv-s1", "draining A1");
          c.text("hv-s2", "draining A1");
          lit(c, ["hv-o1", "hv-o2"]);
          for (var k = 0; k < 30 && !st.clean; k++) await hvSlot(c, 560);
          await hvSlots(c, 6, 560);
          await c.wait(1200);
        }
      },
      { // 04 the classes are isolated: a few more slots, and what p4-pifo-hpfq measures
        run: async function (c) {
          c.text("hv-note", "p4-pifo-hpfq without A1: one PIFO 33.3 / 66.7 %, the tree 50.0 / 50.0 %");
          c.show("hv-note");
          lit(c, ["hv-o1", "hv-o2"]);
          await hvSlots(c, 6, 560);
          await c.wait(1800);
        }
      }
    ]
  };
  chapterHpfq.steps.forEach(function (s) { s.after = s.run; });

  // ======================================================================
  // Tab C: shaping with a token bucket, as in p4-pifo-shaping. Tree root(a,b);
  // shaping.p4 gives class A rank0 0 and class B rank0 1 at the root, rank1 0
  // in the leaves. A1 and B1 each send 80 % of the port (4 slots of 5). With
  // NodeRates=a:30Mbps the bucket of a gains 450 bytes per slot (30 % of a
  // 1500-byte frame time) and a reference to a enters the root once it holds
  // 1500; it fills up to the burst (at least one packet) only while no
  // reference waits, so the rate holds over time (as GCRA). A new bucket starts
  // full, as in P4sim; the bucket is checked once per slot.
  // ======================================================================
  var SH_PKT = 1500, SH_GAIN = 450;
  var SH_ROWS = [[1, "sh-b1", "sh-p1"], [3, "sh-b3", "sh-p3"], [0, "sh-b0", "sh-p0"]];
  function shText(c) {
    var st = c.p.state, h = st.limit ? 62 * Math.min(1, st.tokens / st.cap) : 0;
    var tok = $("sh-tok");
    tok.setAttribute("y", (154 - h).toFixed(1));
    tok.setAttribute("height", h.toFixed(1));
    c.text("sh-tk", st.limit ? st.tokens + " of " + st.cap + " B" : "no limit");
    c.text("sh-na", st.leaf.a.q.length + " waiting");
    c.text("sh-nb", st.leaf.b.q.length + " waiting");
  }
  // a packet of flow f enters its leaf; B1's reference enters the root at once, A1's waits for the bucket
  function shArrive(c, f, ms) {
    var st = c.p.state, leaf = f === 1 ? "a" : "b";
    var pkt = mkEl("sh-pkts", "qp f" + f, "", f === 1 ? "A1" : "B1");
    pkt._f = f;
    pkt._rank = 0;
    c.add(f === 1 ? "sh-r1" : "sh-r3", "hit");
    var moves = [lnEnter(c, st.leaf[leaf], pkt, 346, ms).then(function () { c.rm(f === 1 ? "sh-r1" : "sh-r3", "hit"); })];
    if (f === 1) st.wait++;
    else moves.push(shRef(c, "b", ms));
    return Promise.all(moves);
  }
  // a reference to class cls rises into the root
  function shRef(c, cls, ms) {
    var st = c.p.state, ref = mkEl("sh-pkts", "tref c-" + cls, cls === "a" ? 0 : 1, "→" + cls);
    ref._rank = cls === "a" ? 0 : 1;
    ref._child = cls;
    var j = lnInsert(st.root, ref);
    ref._flying = true;
    var from = cls === "a" ? [[636, 120], [700, 120]] : [[560, 300], [700, 300]];
    qPos(ref, from[0][0], from[0][1]);
    c.add(cls === "a" ? "sh-e-a" : "sh-e-b", "on-violet");
    return Promise.all([
      lnSlide(c, st.root, 260),
      qFly(c, ref, from.concat([[700, 237], [lnSlot(st.root, j), 237]]), ms)
    ]).then(function () {
      ref._flying = false;
      c.rm(cls === "a" ? "sh-e-a" : "sh-e-b", "on-violet");
      return lnSlide(c, st.root, 120);
    });
  }
  // the port can send: the root's smallest reference names the class, whose head leaves; nothing: idle
  function shServe(c, ms) {
    var st = c.p.state, ref = st.root.q.shift(), el, f;
    c.add("sh-port");
    if (!ref) {
      el = mkEl("sh-pkts", "qp idle", "");
      qPos(el, 690, 392);
      f = 0;
      return rbPush(c, st.R, el, [[690, 392]], ms * 0.5).then(function () { c.rm("sh-port"); return 0; });
    }
    var L = st.leaf[ref._child];
    el = L.q.shift();
    f = el._f;
    var y = L.y;
    return Promise.all([
      popOut(c, ref), lnSlide(c, st.root, 300), lnSlide(c, L, 300),
      rbPush(c, st.R, el, [[el._x, y], [566, y], [566, 392], [690, 392]], ms)
    ]).then(function () { c.rm("sh-port"); return f; });
  }
  // one slot: the bucket fills, the hosts send, references pass the bucket, the port sends
  async function shSlot(c, ms) {
    var st = c.p.state, t = st.t++;
    if (st.limit) {
      st.tokens += SH_GAIN;
      if (!st.wait) st.tokens = Math.min(st.tokens, st.cap);
    }
    var moves = [];
    if (st.on[1] && t % 5 !== 4) moves.push(shArrive(c, 1, ms * 0.45));
    if (st.on[3] && t % 5 !== 1) moves.push(shArrive(c, 3, ms * 0.45));
    await Promise.all(moves);
    var pass = [];
    while (st.wait && (!st.limit || st.tokens >= SH_PKT)) {
      st.wait--;
      if (st.limit) st.tokens -= SH_PKT;
      pass.push(shRef(c, "a", ms * 0.55));
    }
    shText(c);
    if (pass.length) c.add("sh-bk", "on-amber");
    await Promise.all(pass);
    c.rm("sh-bk", "on-amber");
    var f = await shServe(c, ms);
    st.cnt[f]++;
    if (!st.on[3] && !st.clean && !st.leaf.b.q.length) {      // B1's last packet has left: count from here
      st.clean = true;
      st.cnt = [0, 0, 0, 0];
      c.text("sh-s", "without B1");
    }
    setShares(c, st.cnt, SH_ROWS);
    shText(c);
  }
  async function shSlots(c, n, ms) {
    for (var i = 0; i < n; i++) await shSlot(c, ms);
  }

  var chapterShaping = {
    reset: function (c) {
      var st = c.p.state;
      $("sh-pkts").textContent = "";
      resetBars(c.p.svg);
      st.leaf = { a: Lane(536, 135, 20, 10, true), b: Lane(536, 329, 20, 10, true) };
      st.root = Lane(922, 237, 20, 13);
      st.R = Ribbon(928, 392, 17, 10);
      st.limit = false; st.tokens = 0; st.cap = SH_PKT; st.wait = 0;
      st.on = [false, true, false, true];
      st.t = 0; st.clean = false; st.cnt = [0, 0, 0, 0];
      shText(c);
    },
    steps: [
      { // 01 strict priority without a limit: A 80 %, B 20 %
        run: async function (c) {
          lit(c, ["sh-ing", "sh-root"]);
          c.text("sh-s", "no limit");
          await shSlots(c, 10, 600);
          await c.wait(1200);
        }
      },
      { // 02 NodeRates=a:30Mbps: A 30 %, B 70 %
        run: async function (c) {
          var st = c.p.state;
          st.limit = true; st.tokens = SH_PKT; st.cap = SH_PKT;   // a new bucket starts full
          st.cnt = [0, 0, 0, 0];
          c.text("sh-attr", "Tree=root(a,b)|NodeRates=a:30Mbps|NodeLimits=a:32,b:32");
          c.add("sh-attr", "changed");
          c.text("sh-s", "A ≤ 30 Mbps");
          c.add("sh-nocode", "changed");
          lit(c, ["sh-bk", "sh-a"]);
          shText(c);
          await shSlots(c, 10, 520);
          await c.wait(1200);
        }
      },
      { // 03 B1 stops: A still 30 %, the port idles
        run: async function (c) {
          var st = c.p.state;
          st.on[3] = false;
          st.cnt = [0, 0, 0, 0];
          c.text("sh-on3", "stopped");
          c.text("sh-s", "B1 stopped");
          lit(c, ["sh-port", "sh-out"]);
          for (var k = 0; k < 40 && !st.clean; k++) await shSlot(c, 440);
          await shSlots(c, 10, 440);
          await c.wait(1200);
        }
      },
      { // 04 burst 3000 bytes: after an idle time two packets pass back to back
        run: async function (c) {
          var st = c.p.state;
          // later: A1 has paused and its leaf is empty
          $("sh-pkts").textContent = "";
          st.leaf.a.q = []; st.leaf.b.q = []; st.root.q = []; st.R.cells = [];
          st.wait = 0; st.tokens = 0; st.cap = 2 * SH_PKT; st.on[1] = false;
          st.cnt = [0, 0, 0, 0]; st.clean = true;
          resetBars(c.p.svg);
          setShares(c, st.cnt, SH_ROWS);
          c.text("sh-attr", "Tree=root(a,b)|NodeRates=a:30Mbps:3000|NodeLimits=a:32,b:32");
          c.add("sh-attr", "changed");
          c.text("sh-on1", "paused");
          c.text("sh-s", "burst 3000 B");
          c.text("sh-note", "later: A1 paused, its leaf is empty; the bucket fills up to 3000 B");
          c.show("sh-note");
          lit(c, ["sh-bk"]);
          shText(c);
          await shSlots(c, 7, 300);
          st.on[1] = true;
          st.cnt = [0, 0, 0, 0];                                // count from A1's return
          setShares(c, st.cnt, SH_ROWS);
          c.text("sh-on1", "sends");
          c.text("sh-note", "A1 sends again: two frames back to back, then one per 1500 B of tokens");
          await shSlots(c, 10, 520);
          await c.wait(1600);
        }
      }
    ]
  };
  chapterShaping.steps.forEach(function (s) { s.after = s.run; });

  // ======================================================================
  // Tab D: the same ranks on a PIFO, on SP-PIFO (sp_pifo.p4) and on AIFO
  // (aifo.p4). Two packets arrive per slot, from slot 1 on each port sends
  // one. SP-PIFO, with 4 queues here: a packet goes into the lowest priority
  // whose bound is at most its rank, and that bound becomes its rank; below
  // every bound it goes into the highest priority and all bounds drop by the
  // difference (push-down); the queues are FIFOs, served by strict priority.
  // AIFO, with C = 8 here (128 in aifo.p4): q = the share of the last 16
  // ranks below the rank, c = the queue's length after the last departure; a
  // packet is admitted if c < C and (c <= C/8 or q <= (C - c) / (7C/8)); else
  // it is dropped. The window is drawn as the arrival saw it: the rank it
  // replaces is amber, and the new rank is written in at the next arrival.
  // ======================================================================
  var AP_IN = [[7, 1], [4, 8], [2, 5], [7, 0], [4, 9], [1, 8], [6]];
  var AP_WIN = [2, 5, 1, 7, 3, 6, 0, 4, 8, 2, 5, 3, 6, 1, 4, 7];
  var AP_C = 8;
  var AP_SPY = [176, 212, 248, 284];
  function apCells(st) {
    var k = 0;
    st.inCells = [];
    AP_IN.forEach(function (slot, s) {
      slot.forEach(function (r) {
        var g = mkEl("ap-pkts", "wc", r);
        qPos(g, 82 + k * 19 + s * 7, 41);
        st.inCells.push(g);
        k++;
      });
    });
    st.winCells = AP_WIN.map(function (r, i) {
      var g = mkEl("ap-pkts", "wc", r);
      qPos(g, 349 + i * 18, 362);
      return g;
    });
  }
  function apBounds(c) {
    var b = c.p.state.b;
    for (var i = 0; i < 4; i++) c.text("ap-b" + i, "bound " + b[i]);
  }
  // the rank that the last arrival put into the window, drawn now
  function apFlush(c) {
    var st = c.p.state, p = st.pend;
    if (!p) return;
    st.winCells[p.k].querySelector("text").textContent = String(p.r);
    st.pend = null;
  }
  // one packet of rank r arrives at the three ports
  function apArrive(c, r, ms) {
    var st = c.p.state, moves = [];
    st.inCells[st.nIn++].classList.add("used");
    // the PIFO
    var e1 = mkEl("ap-pkts", "qp rk", r);
    e1._rank = r;
    moves.push(lnEnter(c, st.pf, e1, 312, ms));
    // SP-PIFO: push-up from the lowest priority, or push-down
    var q = -1, i;
    for (i = 3; i >= 0; i--) { if (r >= st.b[i]) { q = i; break; } }
    if (q >= 0) {
      c.text("ap-sx", "rank " + r + " ≥ bound " + st.b[q] + " of prio " + (7 - q) + ":");
      c.text("ap-sx2", "push-up, its bound becomes " + r);
      st.b[q] = r;
    } else {
      var cost = st.b[0] - r;
      c.text("ap-sx", "rank " + r + " is below every bound:");
      c.text("ap-sx2", "push-down: prio 7, all bounds − " + cost);
      st.b = st.b.map(function (x, k) { return k ? x - cost : r; });
      q = 0;
      st.pd++;
      c.text("ap-pd", "push-downs " + st.pd);
      c.add("ap-pd", "changed");
    }
    apBounds(c);
    for (i = 0; i < 4; i++) c.rm("ap-b" + i, "changed");
    c.add("ap-b" + q, "changed");
    var e2 = mkEl("ap-pkts", "qp rk", r);
    e2._rank = r;
    moves.push(lnEnter(c, st.sp[q], e2, 352, ms));
    // AIFO: the quantile among the last 16 ranks as they are before this one;
    // the oldest (amber) is the one it replaces, drawn at the next arrival
    apFlush(c);
    var smaller = 0;
    st.win.forEach(function (w, k) {
      st.winCells[k].classList.toggle("lo", w < r);
      st.winCells[k].classList.remove("at");
      if (w < r) smaller++;
    });
    st.winCells[st.next].classList.add("at");
    st.pend = { k: st.next, r: r };
    st.win[st.next] = r;
    st.next = (st.next + 1) % 16;
    c.text("ap-wl", "the last 16 ranks before rank " + r + "; it replaces the amber one");
    var drop = st.c > AP_C / 8 && (st.c >= AP_C || smaller * 7 * AP_C > 128 * (AP_C - st.c));
    c.text("ap-ax", "rank " + r + ": " + smaller + " of 16 below, q = " + (smaller / 16).toFixed(2));
    c.text("ap-ax2", st.c <= AP_C / 8 ? "c = " + st.c + " ≤ C/8: admitted" :
      "c = " + st.c + ": limit (8 − " + st.c + ")/7 = " + ((AP_C - st.c) / 7).toFixed(2) + (drop ? ", dropped" : ", admitted"));
    var e3 = mkEl("ap-pkts", "qp rk", r);
    e3._rank = r;
    if (drop) {
      st.drops.push(r);
      c.text("ap-drop", "dropped: " + st.drops.join(" "));
      c.add("ap-drop", "changed");
      qPos(e3, 352, 395);
      e3.classList.add("drop");
      moves.push(c.tween(ms, function (u) { qPos(e3, 352, 395 + 22 * u); e3.style.opacity = String(1 - u); })
        .then(function () { e3.remove(); }));
    } else {
      moves.push(lnEnter(c, st.ai, e3, 352, ms));
    }
    return Promise.all(moves);
  }
  // each port sends one packet
  function apServe(c, ms) {
    var st = c.p.state, moves = [], on = [];
    var a = st.pf.q.shift();
    if (a) {
      on.push("ap-p1");
      moves.push(lnSlide(c, st.pf, 300), rbPush(c, st.R[0], a, [[a._x, 95], [686, 95]], ms));
    }
    for (var k = 0; k < 4 && !st.sp[k].q.length; k++) { /* the highest priority with a packet */ }
    if (k < 4) {
      var b = st.sp[k].q.shift(), y = AP_SPY[k];
      var before = st.sp.some(function (L) { return L.q.some(function (el) { return el._rank < b._rank; }); });
      if (before) {
        b.classList.add("inv");
        st.inv++;
        c.text("ap-inv", "out of order " + st.inv);
        c.add("ap-inv", "changed");
      }
      on.push("ap-p2");
      moves.push(lnSlide(c, st.sp[k], 300), rbPush(c, st.R[1], b, [[b._x, y], [646, y], [646, 230], [686, 230]], ms));
    }
    var d = st.ai.q.shift();
    if (d) {
      st.c = st.ai.q.length;                                  // AifoEgress: the queue's length as it leaves
      c.text("ap-c", "c = " + st.c + " after the last departure");
      on.push("ap-p3");
      moves.push(lnSlide(c, st.ai, 300), rbPush(c, st.R[2], d, [[d._x, 395], [686, 395]], ms));
    }
    on.forEach(function (id) { c.add(id); });                  // only the ports that send
    return Promise.all(moves).then(function () {
      on.forEach(function (id) { c.rm(id); });
    });
  }
  async function apSlot(c, s, ms) {
    var st = c.p.state;
    for (var i = 0; i < AP_IN[s].length; i++) await apArrive(c, AP_IN[s][i], ms);
    if (s >= 1) await apServe(c, ms);
    st.slot = s + 1;
  }
  function apEmpty(st) {
    return !st.pf.q.length && !st.ai.q.length && st.sp.every(function (L) { return !L.q.length; });
  }

  var chapterApprox = {
    reset: function (c) {
      var st = c.p.state;
      $("ap-pkts").textContent = "";
      st.pf = Lane(622, 95, 22, 14);
      st.sp = AP_SPY.map(function (y) { return Lane(622, y, 22, 12, true); });
      st.ai = Lane(622, 395, 22, 12, true);
      st.R = [Ribbon(936, 95, 17, 13), Ribbon(936, 230, 17, 13), Ribbon(936, 395, 17, 13)];
      st.b = [1, 3, 5, 7];
      st.win = AP_WIN.slice(); st.next = 0; st.c = 0; st.pend = null;
      st.pd = 0; st.inv = 0; st.drops = []; st.nIn = 0; st.slot = 0;
      apCells(st);
    },
    steps: [
      { // 01 three ports, the same ranks
        run: async function (c) {
          var order = [["ap-pf"], ["ap-sp"], ["ap-ai"]];
          for (var k = 0; k < order.length; k++) {
            lit(c, order[k]);
            await c.wait(650);
          }
          lit(c, []);
          await c.wait(900);
        }
      },
      { // 02 SP-PIFO pushes up; the ports start to send
        run: async function (c) {
          lit(c, ["ap-sp"]);
          for (var s = 0; s < 3; s++) await apSlot(c, s, 620);
          await c.wait(1400);
        }
      },
      { // 03 rank 0 is below every bound: push-down; AIFO drops rank 7
        run: async function (c) {
          lit(c, ["ap-sp"]);
          await apSlot(c, 3, 760);
          await c.wait(1800);
        }
      },
      { // 04 AIFO: admission by rank
        run: async function (c) {
          lit(c, ["ap-ai"]);
          for (var s = 4; s < AP_IN.length; s++) await apSlot(c, s, 660);
          await c.wait(1400);
        }
      },
      { // 05 the rest leaves: in order, out of order, or first come first served
        run: async function (c) {
          var st = c.p.state;
          c.text("ap-sx", "");
          c.text("ap-sx2", "");
          c.text("ap-ax", "");
          c.text("ap-ax2", "");
          apFlush(c);                                           // the window after the last arrival
          st.winCells.forEach(function (g) { g.classList.remove("lo", "at"); });
          c.text("ap-wl", "the last 16 ranks, after the last arrival");
          while (!apEmpty(st)) await apServe(c, 560);
          c.text("ap-o1", "always the smallest rank waiting");
          c.text("ap-o2", st.inv + " sent before a smaller rank (amber)");
          c.text("ap-o3", "first come, first served; " + st.drops.length + " dropped");
          c.add("ap-o2", "changed");
          await c.wait(2200);
        }
      }
    ]
  };
  chapterApprox.steps.forEach(function (s) { s.after = s.run; });

  // ======================================================================
  // Chapter 4: custom headers
  // ======================================================================
  var LAYOUTS = {
    normal: { eth: 140, ip: 268, udp: 422, pay: 530, cus: null },
    before: { eth: 72, cus: 200, ip: 336, udp: 490, pay: 598 },
    after: { eth: 72, ip: 200, cus: 354, udp: 490, pay: 598 }
  };
  var TRACK_X = [83, 247, 410, 573, 737];
  var BLOCKS = ["eth", "ip", "udp", "pay", "cus"];

  function setBlock(name, x, y) {
    $("s3-b-" + name).setAttribute("transform", "translate(" + x.toFixed(2) + " " + y.toFixed(2) + ")");
  }
  // move the header blocks to a layout; cusDy lifts the custom header above the row
  function layout(c, name, ms, cusDy, ease) {
    var pos = c.p.state.pos;
    var target = LAYOUTS[name], cusX = LAYOUTS[c.mode || "before"].cus;
    var from = {}, to = {};
    BLOCKS.forEach(function (b) {
      from[b] = { x: pos[b].x, y: pos[b].y };
      to[b] = b === "cus"
        ? { x: target.cus === null ? cusX : target.cus, y: cusDy || 0 }
        : { x: target[b], y: 0 };
    });
    return c.tween(ms, function (t) {
      BLOCKS.forEach(function (b) {
        pos[b].x = from[b].x + (to[b].x - from[b].x) * t;
        pos[b].y = from[b].y + (to[b].y - from[b].y) * t;
        setBlock(b, pos[b].x, pos[b].y);
      });
    }, ease);
  }
  function marker(c, k, ms) {
    var st = c.p.state, from = st.mx === undefined ? TRACK_X[0] : st.mx, to = TRACK_X[k];
    var m = $("s3-marker");
    return c.tween(ms, function (t) {
      st.mx = from + (to - from) * t;
      m.setAttribute("cx", st.mx.toFixed(2));
      m.setAttribute("cy", "44");
    });
  }
  function showCustom(on) { $("s3-b-cus").classList.toggle("hidden-block", !on); }

  // the two note lines under the packet, per step and per position of the custom header
  var NOTES = [
    { before: ["etherType 0x0800 tells the receiver that IPv4 comes next", ""] },
    {
      before: ["CustomHeader: proto_id (16 bits) + dst_id (16 bits)", "LAYER_3 + ADD_BEFORE: goes between Ethernet and IPv4"],
      after: ["CustomHeader: proto_id (16 bits) + dst_id (16 bits)", "LAYER_3 + ADD_AFTER: goes between IPv4 and UDP"]
    },
    {
      before: ["etherType 0x00DC: a custom header follows", "the custom header keeps 0x0800, so IPv4 can be restored"],
      after: ["IPv4 protocol 0xDC: a custom header follows", "the custom header keeps 0x11, so UDP can be restored"]
    },
    {
      before: ["the switch parses ethernet → custom → ipv4", ""],
      after: ["the switch parses ethernet → ipv4 → custom", ""]
    },
    { before: ["custom header removed, original type field restored", "the IPv4 stack of Host 2 sees an ordinary packet"] }
  ];
  function notes(c, k) {
    var n = NOTES[k][c.mode] || NOTES[k].before;
    c.text("s3-note1", n[0]);
    c.text("s3-note2", n[1]);
  }

  var chapterHeaders = {
    reset: function (c) {
      var st = c.p.state;
      st.pos = {};
      var cusX = LAYOUTS[c.mode || "before"].cus;
      BLOCKS.forEach(function (b) {
        st.pos[b] = b === "cus" ? { x: cusX, y: -62 } : { x: LAYOUTS.normal[b], y: 0 };
        setBlock(b, st.pos[b].x, st.pos[b].y);
      });
      showCustom(false);
      st.mx = TRACK_X[0];
      var m = $("s3-marker");
      m.setAttribute("cx", TRACK_X[0]);
      m.setAttribute("cy", "44");
      if (c.mode === "after") {
        c.text("s3-pg-t2", "ipv4");
        c.text("s3-pg-t3", "custom");
        c.text("s3-pg-l1", "0x0800");
        c.text("s3-pg-l2", "0xDC");
      }
    },
    steps: [
      { // 01 an ordinary packet
        run: async function (c) {
          c.add("s3-c1");
          await c.wait(500);
          c.add("s3-f-eth", "changed");
          await c.wait(1600);
        }
      },
      { // 02 describe the header
        run: async function (c) {
          c.add("s3-c2");
          await marker(c, 1, 700);
          await layout(c, c.mode, 900, -62);
          showCustom(true);
          notes(c, 1);
          await c.wait(1800);
        },
        after: function (c) {
          return marker(c, 1, 0).then(function () { return layout(c, c.mode, 0, -62); }).then(function () {
            showCustom(true);
            notes(c, 1);
          });
        }
      },
      { // 03 the sending device inserts it
        run: async function (c) {
          c.add("s3-c2");
          await layout(c, c.mode, 750, 0, easeOutBack);
          if (c.mode === "after") {
            c.text("s3-f-ip", "protocol 0xDC (custom)");
            c.add("s3-f-ip", "changed");
            c.text("s3-f-cus", "next: 0x11 (UDP)");
          } else {
            c.text("s3-f-eth", "etherType 0x00DC");
            c.add("s3-f-eth", "changed");
          }
          notes(c, 2);
          await c.wait(2200);
        },
        after: function (c) {
          return layout(c, c.mode, 0, 0).then(function () {
            if (c.mode === "after") {
              c.text("s3-f-ip", "protocol 0xDC (custom)");
              c.text("s3-f-cus", "next: 0x11 (UDP)");
            } else {
              c.text("s3-f-eth", "etherType 0x00DC");
            }
            notes(c, 2);
          });
        }
      },
      { // 04 P4 switches parse it
        run: async function (c) {
          c.add("s3-c3");
          await marker(c, 2, 900);
          c.show("s3-pg");
          notes(c, 3);
          // the custom header is the 2nd parser state before IPv4, the 3rd after it
          var customSecond = c.mode !== "after";
          await c.wait(350);
          c.add("s3-pg-n1");
          await c.wait(450);
          c.add("s3-pg-e1");
          c.add("s3-pg-n2", customSecond ? "on-amber" : "on");
          await c.wait(450);
          c.add("s3-pg-e2");
          c.add("s3-pg-n3", customSecond ? "on" : "on-amber");
          await c.wait(350);
          c.show("s3-pg-tab");
          await c.wait(1800);
        },
        after: function (c) { return marker(c, 2, 0).then(function () { notes(c, 3); }); }
      },
      { // 05 the receiver removes it
        run: async function (c) {
          c.add("s3-c4");
          await marker(c, 3, 900);
          await layout(c, c.mode, 600, -62);
          showCustom(false);
          if (c.mode === "after") {
            c.text("s3-f-ip", "protocol 0x11 (UDP)");
            c.add("s3-f-ip", "changed");
          } else {
            c.text("s3-f-eth", "etherType 0x0800");
            c.add("s3-f-eth", "changed");
          }
          notes(c, 4);
          await layout(c, "normal", 800, -62);
          await marker(c, 4, 800);
          c.add("s3-c5");
          await c.wait(1600);
        }
      }
    ]
  };

  // ======================================================================
  // Chapter 3, live model: a small discrete-event simulation of the same rules
  // for one output port (flow f uses queue f). With SwitchRate > 0, packets
  // first wait in the input buffer (FIFO, 128 packets) for the pipeline, which
  // takes one per 1 / SwitchRate and takes a packet at once when it is idle.
  // Port 1 sends one frame at a time at the link's data rate; when it is free,
  // it takes the highest queue whose head is due.
  // ======================================================================
  var LINKS = [1, 2, 5, 10, 20, 50, 100, 1000];               // Mbps
  var FRAME_BITS = (1000 + 8 + 20 + 14) * 8;                 // 1000-byte payload + UDP, IPv4, Ethernet
  var IN_CAP = 128, BIN = 0.2, NBINS = 50;                    // 50 bins of 0.2 s = the last 10 s
  var AHEAD = 30;   // packets a flow may start ahead of V; stfq.p4's MAX_AHEAD (30000 bytes x cost) is about 14 packets of a weight-1 flow
  var CW = 560, CX0 = 44, CX1 = 478, CY0 = 12, CY1 = 176;     // chart geometry (viewBox 560 x 206)
  var BASE = { r1: 300, r2: 600, r3: 700, sw: 0, cap: 128, lim: false, limr: 250, link: 3, sched: "strict" };
  var PRESETS = {
    starve: { note: "Port 1's 10 Mbps link sends about 1200 packets per second; the flows offer 1600. Strict priority serves all 700 of flow 3 and the remaining 500 of flow 2's 600; flow 1 gets nothing, so queue 1 fills up and drops every new packet." },
    limit: { lim: true, note: "Queue 3 may send only 250 packets per second. Whenever its next packet is not due yet, port 1 takes a lower queue: flows 2 and 1 now get all they offer, while queue 3 overflows." },
    light: { r1: 200, r2: 250, r3: 300, note: "750 packets per second is well below the 1200 that port 1 can send. A packet waits at most for the frame on the wire and the few packets just before it, the queues stay almost empty, and priority hardly matters." },
    pipe: { sw: 1000, note: "SwitchRate 1000 makes the pipeline slower than the link. The packets now wait in the input buffer, in arrival order and without priorities, and a full buffer drops whatever arrives: flow 3 loses packets too, and how many each flow keeps depends on when its packets arrive, not on its priority. The output queues stay almost empty." },
    fair: { sched: "pifo", note: "The flows of the default scenario, with a PIFO and the ranks of fair queueing (chapter 4). Flow 1 sends less than its share and gets all its 300 packets per second; flows 2 and 3 split the rest, about 450 each. Their extra packets are dropped by the ingress when they run too far ahead of the virtual time, as MAX_AHEAD does in p4-pifo-stfq, so the PIFO never fills." }
  };
  var CUSTOM_NOTE = "Your own settings: watch where packets wait, where they are dropped and how long they wait.";

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function keyEl(f) { return el("i", "key f" + f); }

  function initSandbox(root) {
    var form = root.querySelector(".sb-controls");
    var inp = function (n) { return form.elements[n]; };
    var runBtn = root.querySelector('[data-act="run"]');
    var note = root.querySelector(".sb-note");
    var clockEl = root.querySelector(".sb-clock");
    var plot = root.querySelector(".sb-plot");
    var svg = plot.querySelector("svg");
    var tip = plot.querySelector(".sb-tip");
    var presetBtns = Array.prototype.slice.call(root.querySelectorAll("[data-preset]"));
    var P = {}, S = null;
    var wants = !reduced(), visible = false, loop = 0, lastTable = 0;
    var hoverBack = null, chartDirty = true;

    // ----- fixed parts: input buffer and queue lanes, legend, table rows -----
    var lanesBox = root.querySelector(".sb-lanes"), lanes = [];
    function addLane(label, fillCls, rowCls) {
      var row = el("div", "sb-lane" + (rowCls ? " " + rowCls : ""));
      var track = el("span", "sb-track"), fill = el("span", "sb-fill" + (fillCls ? " " + fillCls : ""));
      var val = el("span", "sb-val");
      var lab = el("span", "", label);
      track.appendChild(fill);
      row.appendChild(lab);
      row.appendChild(track);
      row.appendChild(val);
      lanesBox.appendChild(row);
      return { row: row, lab: lab, fill: fill, val: val };
    }
    var inLane = addLane("in", "", "in");
    for (var k = 7; k >= 0; k--) lanes[k] = addLane("q" + k, k >= 1 && k <= 3 ? "f" + k : "");

    // the labels that name the queue of a flow, which the PIFO does not have
    var legend = root.querySelector(".sb-legend"), legendText = [], rowText = [];
    [1, 2, 3].forEach(function (f) {
      var li = el("li");
      li.appendChild(keyEl(f));
      legendText[f] = document.createTextNode("Flow " + f + " · q" + f);
      li.appendChild(legendText[f]);
      legend.appendChild(li);
    });
    var refLi = el("li");
    refLi.appendChild(el("i", "ref-key"));
    refLi.appendChild(document.createTextNode("port 1 line rate"));
    legend.appendChild(refLi);

    var qDropTh = root.querySelector(".sb-table thead th:nth-child(5)");   // "Dropped: queue"
    var tbody = root.querySelector(".sb-table tbody"), cells = [];
    [1, 2, 3].forEach(function (f) {
      var tr = el("tr"), first = el("td");
      first.appendChild(keyEl(f));
      rowText[f] = document.createTextNode("Flow " + f + " · :" + (1000 + 1000 * f) + " → q" + f);
      first.appendChild(rowText[f]);
      tr.appendChild(first);
      cells[f] = [];
      for (var i = 0; i < 6; i++) { var td = el("td"); tr.appendChild(td); cells[f].push(td); }
      tbody.appendChild(tr);
    });

    // ----- parameters -----
    function out(name, text) {
      var o = inp(name).parentNode.querySelector("output");
      if (o) o.textContent = text;
    }
    function pps(v) { return v >= 10000 ? Math.round(v / 1000) + "k" : String(Math.round(v)); }
    function linePps() { return P.link * 1e6 / FRAME_BITS; }
    function read() {
      P.rate = [0, +inp("r1").value, +inp("r2").value, +inp("r3").value];
      P.sw = +inp("sw").value;
      P.cap = +inp("cap").value;
      P.lim = inp("lim").checked;
      P.limr = +inp("limr").value;
      P.link = LINKS[+inp("link").value];
      P.sched = inp("sched").value;
      var pifo = P.sched === "pifo";
      inp("lim").disabled = pifo;                // a PIFO has no queue 3 to limit
      inp("limr").disabled = !P.lim || pifo;
      for (var g = 1; g <= 3; g++) {
        var flowName = "Flow " + g + " · :" + (1000 + 1000 * g) + (pifo ? "" : " → q" + g);
        legendText[g].textContent = "Flow " + g + (pifo ? "" : " · q" + g);
        rowText[g].textContent = flowName;
        inp("r" + g).parentNode.querySelector(".sb-name").lastChild.textContent = flowName;
      }
      qDropTh.textContent = pifo ? "Dropped: rank" : "Dropped: queue";
      if (pifo) qDropTh.title = "Dropped by the ingress for starting too far ahead of the virtual time (MAX_AHEAD), or by a full PIFO (DropPolicy LargestRank)";
      else qDropTh.removeAttribute("title");
      for (var f = 1; f <= 3; f++) out("r" + f, P.rate[f] + " pps");
      out("sw", P.sw ? P.sw + " pps" : "0 = no limit");
      out("cap", P.cap + " packets");
      out("limr", P.limr + " pps");
      out("link", P.link + " Mbps ≈ " + pps(linePps()) + " pps");
      chartDirty = true;
    }
    function setPreset(name) {
      presetBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-preset") === name ? "true" : "false"); });
      note.textContent = name ? PRESETS[name].note : CUSTOM_NOTE;
    }
    function applyPreset(name) {
      var v = {}, p = PRESETS[name];
      Object.keys(BASE).forEach(function (key) { v[key] = p[key] !== undefined ? p[key] : BASE[key]; });
      ["r1", "r2", "r3", "sw", "cap", "limr", "link"].forEach(function (key) { inp(key).value = v[key]; });
      inp("lim").checked = v.lim;
      inp("sched").value = v.sched;
      read();
      restart();
      setPreset(name);
      hoverBack = null;
      draw(true);
    }

    // ----- the model (times in s) -----
    function newBin(i) { return { i: i, n: [0, 0, 0, 0], d: [0, 0, 0, 0], dn: [0, 0, 0, 0], w: [0, 0, 0, 0], wn: [0, 0, 0, 0] }; }
    function restart() {
      S = {
        now: 0, next: [Infinity, 0, 0, 0],
        inq: [], pipeFree: 0, pipeEvt: Infinity,
        q: [], last: [], busy: false, txCur: null, txDone: Infinity, retry: Infinity,
        inDrop: [0, 0, 0, 0], drop: [0, 0, 0, 0], bins: [], cur: newBin(0),
        pifo: [], V: 0, F: [0, 0, 0, 0]   // the PIFO, its virtual time, each flow's finish
      };
      for (var k = 0; k < 8; k++) { S.q.push([]); S.last.push(-Infinity); }
      for (var f = 1; f <= 3; f++) S.next[f] = P.rate[f] > 0 ? f * 0.0003 : Infinity;
      chartDirty = true;
    }
    function queueRate(k) { return k === 3 && P.lim ? P.limr : Infinity; }
    function roll(t) {
      while (t >= (S.cur.i + 1) * BIN) {
        S.bins.push(S.cur);
        if (S.bins.length > NBINS) S.bins.shift();
        S.cur = newBin(S.cur.i + 1);
        chartDirty = true;
      }
    }
    // PIFO: the ingress gives the packet the rank of start-time fair queueing
    // (one size, equal weights, as in chapter 4); as stfq.p4 (MAX_AHEAD), it
    // drops a packet that would start more than AHEAD after V, without moving
    // the flow's finish time. The packet goes in after the packets of a smaller
    // or equal rank; a full PIFO drops the largest rank.
    function toPifo(p) {
      var f = p.f, q = S.pifo, rank = Math.max(S.V, S.F[f]);
      if (rank - S.V > AHEAD) { S.drop[f]++; return; }
      S.F[f] = rank + 1;
      if (q.length >= P.cap) {
        if (rank >= q[q.length - 1].rank) { S.drop[f]++; return; }
        S.drop[q.pop().f]++;
      }
      var lo = 0, hi = q.length;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (q[mid].rank <= rank) lo = mid + 1; else hi = mid; }
      q.splice(lo, 0, { f: f, enq: S.now, rank: rank });
      tryPort();
    }
    // the pipeline hands the packet to its output queue (tail drop)
    function toQueue(p) {
      if (P.sched === "pifo") { toPifo(p); return; }
      var k = p.f, q = S.q[k];
      if (q.length >= P.cap) { S.drop[k]++; return; }
      var due = Math.max(S.now, S.last[k] + 1 / queueRate(k));
      S.last[k] = due;
      q.push({ f: p.f, enq: S.now, due: due });
      tryPort();
    }
    // the pipeline takes the oldest packet of the input buffer
    function serveIngress() {
      S.pipeEvt = Infinity;
      if (!S.inq.length) return;
      var p = S.inq.shift();
      S.cur.w[p.f] += S.now - p.t;
      S.cur.wn[p.f]++;
      S.pipeFree = S.now + 1 / P.sw;
      if (S.inq.length) S.pipeEvt = S.pipeFree;
      toQueue(p);
    }
    function arrive(f) {
      S.next[f] = P.rate[f] > 0 ? S.now + 1 / P.rate[f] : Infinity;
      var p = { f: f, t: S.now };
      if (!P.sw) { toQueue(p); return; }   // no limit: the pipeline takes it at once
      if (S.inq.length >= IN_CAP) { S.inDrop[f]++; return; }
      S.inq.push(p);
      if (S.pipeEvt === Infinity) {
        if (S.now >= S.pipeFree) serveIngress();
        else S.pipeEvt = S.pipeFree;
      }
    }
    // port 1 is free: it takes the head of the highest due queue, or waits
    function startTx(p) {
      S.cur.d[p.f] += S.now - p.enq;
      S.cur.dn[p.f]++;
      S.busy = true;
      S.txCur = p;
      S.txDone = S.now + FRAME_BITS / (P.link * 1e6);
      S.retry = Infinity;
    }
    function tryPort() {
      if (S.busy) return;
      if (P.sched === "pifo") {
        if (!S.pifo.length) return;
        var head = S.pifo.shift();
        S.V = head.rank;                       // the virtual time follows the packet that leaves
        startTx(head);
        return;
      }
      var next = Infinity;
      for (var k = 7; k >= 0; k--) {
        var q = S.q[k];
        if (!q.length) continue;
        if (q[0].due <= S.now + 1e-12) {
          startTx(q.shift());
          return;
        }
        next = Math.min(next, q[0].due);
      }
      S.retry = next;
    }
    function txDone() {
      S.cur.n[S.txCur.f]++;
      S.busy = false;
      S.txCur = null;
      S.txDone = Infinity;
      tryPort();
    }
    function advance(to) {
      for (;;) {
        var fa = 1;
        if (S.next[2] < S.next[fa]) fa = 2;
        if (S.next[3] < S.next[fa]) fa = 3;
        var t = Math.min(S.next[fa], S.pipeEvt, S.txDone, S.retry);
        if (t > to) break;
        roll(t);
        S.now = t;
        if (t === S.txDone) txDone();
        else if (t === S.retry) { S.retry = Infinity; tryPort(); }
        else if (t === S.pipeEvt) serveIngress();
        else arrive(fa);
      }
      roll(to);
      S.now = to;
    }

    // ----- drawing -----
    function recent() {
      var b = S.bins.slice(-5), r = { n: [0, 0, 0, 0], d: [0, 0, 0, 0], dn: [0, 0, 0, 0], w: [0, 0, 0, 0], wn: [0, 0, 0, 0], secs: b.length * BIN };
      b.forEach(function (x) {
        for (var f = 1; f <= 3; f++) { r.n[f] += x.n[f]; r.d[f] += x.d[f]; r.dn[f] += x.dn[f]; r.w[f] += x.w[f]; r.wn[f] += x.wn[f]; }
      });
      return r;
    }
    function draw(full) {
      var m = S.inq.length;
      inLane.fill.style.width = Math.min(100, m / IN_CAP * 100) + "%";
      inLane.val.textContent = m + " / " + IN_CAP;
      inLane.val.classList.toggle("full", m >= IN_CAP);
      var pifo = P.sched === "pifo", per = [0, 0, 0, 0];
      if (pifo) S.pifo.forEach(function (p) { per[p.f]++; });
      for (var k = 0; k < 8; k++) {
        // PIFO: the top lane is the PIFO, lanes 1 to 3 show each flow's packets in it
        var n = pifo ? (k === 7 ? S.pifo.length : per[k]) : S.q[k].length;
        var shown = !pifo || k === 7 || (k >= 1 && k <= 3);
        lanes[k].row.style.display = shown ? "" : "none";
        lanes[k].lab.textContent = pifo ? (k === 7 ? "PIFO" : "f" + k) : "q" + k;
        lanes[k].fill.style.width = Math.min(100, n / P.cap * 100) + "%";
        lanes[k].val.textContent = n + " / " + P.cap;
        lanes[k].val.classList.toggle("full", (pifo ? S.pifo.length : n) >= P.cap);
      }
      clockEl.textContent = "t = " + S.now.toFixed(1) + " s";
      if (chartDirty) { chartDirty = false; drawChart(); }
      if (full) drawTable();
    }
    function ms(x) { return x < 0.0095 ? (x * 1000).toFixed(2) + " ms" : (x * 1000).toFixed(1) + " ms"; }
    function drawTable() {
      var r = recent();
      for (var f = 1; f <= 3; f++) {
        var c = cells[f], q = P.sched === "pifo" ? S.pifo.filter(function (p) { return p.f === f; }) : S.q[f];
        c[0].textContent = P.rate[f] + " pps";
        c[1].textContent = r.secs ? Math.round(r.n[f] / r.secs) + " pps" : "–";
        c[2].textContent = S.inDrop[f].toLocaleString("en-US");
        c[3].textContent = S.drop[f].toLocaleString("en-US");
        c[4].textContent = r.wn[f] ? ms(r.w[f] / r.wn[f]) : "–";
        var starved = !r.dn[f] && q.length > 0;
        c[5].classList.toggle("warn", starved);
        c[5].textContent = r.dn[f] ? ms(r.d[f] / r.dn[f])
          : starved ? "starved, " + (S.now - q[0].enq).toFixed(1) + " s" : "–";
      }
    }
    function niceScale(v) {
      var best = null;
      [50, 100, 200, 250, 500].forEach(function (s) {
        var m = Math.max(2, Math.ceil(v / s));
        if (m <= 6 && (!best || s * m < best.max)) best = { max: s * m, step: s };
      });
      return best || { max: Math.ceil(v / 500) * 500, step: 500 };
    }
    function drawChart() {
      var line = linePps(), top = Math.max(P.rate[1], P.rate[2], P.rate[3], 100);
      if (line <= 2500) top = Math.max(top, line);
      var sc = niceScale(top * 1.08);
      var b = S.bins, n = b.length, dx = (CX1 - CX0) / (NBINS - 1);
      var X = function (j) { return CX1 - (n - 1 - j) * dx; };
      var Y = function (v) { return CY1 - Math.min(v, sc.max) / sc.max * (CY1 - CY0); };
      var h = [];
      for (var v = 0; v <= sc.max + 1e-9; v += sc.step) {
        var y = Y(v).toFixed(1);
        if (v > 0) h.push('<line class="grid" x1="' + CX0 + '" x2="' + CX1 + '" y1="' + y + '" y2="' + y + '"/>');
        h.push('<text x="' + (CX0 - 6) + '" y="' + (Y(v) + 3.5).toFixed(1) + '" text-anchor="end">' + v + "</text>");
      }
      h.push('<line class="axis" x1="' + CX0 + '" x2="' + CX1 + '" y1="' + CY1 + '" y2="' + CY1 + '"/>');
      h.push('<text x="' + CX0 + '" y="194">−10 s</text>');
      h.push('<text x="' + ((CX0 + CX1) / 2) + '" y="194" text-anchor="middle">−5 s</text>');
      h.push('<text x="' + CX1 + '" y="194" text-anchor="end">now</text>');
      refLi.style.display = line > sc.max ? "none" : "";   // the legend names the line only when it is drawn
      if (line <= sc.max) {
        var yl = Y(line).toFixed(1);
        h.push('<line class="ref" x1="' + CX0 + '" x2="' + CX1 + '" y1="' + yl + '" y2="' + yl + '"/>');
      }
      if (n) {
        var r = recent(), ends = [];
        for (var f = 1; f <= 3; f++) {
          var pts = b.map(function (x, j) { return X(j).toFixed(1) + "," + Y(x.n[f] / BIN).toFixed(1); }).join(" ");
          h.push('<polyline class="ln f' + f + '" points="' + pts + '"/>');
          var avg = r.n[f] / r.secs;
          ends.push({ f: f, v: avg, y: Y(avg) });
        }
        // direct labels at the line ends, pushed apart so they never overlap
        ends.sort(function (a, c) { return a.y - c.y; });
        for (var i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
        var over = ends[ends.length - 1].y - (CY1 + 2);
        if (over > 0) ends.forEach(function (e) { e.y -= over; });
        ends.forEach(function (e) {
          var ly = e.y.toFixed(1);
          h.push('<line class="tick-f' + e.f + '" stroke-width="2" x1="' + (CX1 + 4) + '" x2="' + (CX1 + 12) + '" y1="' + ly + '" y2="' + ly + '"/>');
          h.push('<text class="dl" x="' + (CX1 + 15) + '" y="' + (e.y + 3.5).toFixed(1) + '">q' + e.f + " · " + Math.round(e.v) + "</text>");
        });
        if (hoverBack !== null) {
          var j = Math.max(0, n - 1 - hoverBack), xh = X(j);
          h.push('<line class="xh" x1="' + xh.toFixed(1) + '" x2="' + xh.toFixed(1) + '" y1="' + CY0 + '" y2="' + CY1 + '"/>');
          for (f = 1; f <= 3; f++) h.push('<circle class="dot f' + f + '" cx="' + xh.toFixed(1) + '" cy="' + Y(b[j].n[f] / BIN).toFixed(1) + '" r="4"/>');
          showTip(j, xh);
        } else {
          tip.hidden = true;
        }
      } else {
        tip.hidden = true;
      }
      svg.innerHTML = h.join("");
    }
    function showTip(j, x) {
      var b = S.bins[j], ago = (S.bins.length - 1 - j) * BIN;
      tip.textContent = "";
      tip.appendChild(el("div", "when", ago < 0.05 ? "latest 0.2 s" : ago.toFixed(1) + " s ago"));
      [3, 2, 1].forEach(function (f) {
        var row = el("div", "row"), key = el("i");
        key.style.borderColor = "var(--f" + f + ")";
        row.appendChild(key);
        row.appendChild(el("b", "", String(Math.round(b.n[f] / BIN))));
        row.appendChild(el("span", "", "pps · flow " + f));
        tip.appendChild(row);
      });
      tip.hidden = false;
      var w = plot.clientWidth, px = x / CW * w;
      if (px > w * 0.55) { tip.style.left = ""; tip.style.right = (w - px + 12) + "px"; }
      else { tip.style.right = ""; tip.style.left = (px + 12) + "px"; }
    }

    // ----- running -----
    function start() {
      var id = ++loop, last = null;
      requestAnimationFrame(function frame(ts) {
        if (id !== loop) return;
        if (last !== null) advance(S.now + Math.min(0.1, (ts - last) / 1000));
        last = ts;
        var full = ts - lastTable > 250;
        if (full) lastTable = ts;
        draw(full);
        requestAnimationFrame(frame);
      });
    }
    var running = false;
    function sync() {
      runBtn.textContent = wants ? "Pause" : "Run";
      var should = wants && visible;
      if (should && !running) { running = true; start(); }
      else if (!should && running) { running = false; loop++; }
    }

    runBtn.addEventListener("click", function () { wants = !wants; sync(); });
    root.querySelector('[data-act="restart"]').addEventListener("click", function () { restart(); draw(true); });
    presetBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyPreset(btn.getAttribute("data-preset"));
        if (!wants) { wants = true; sync(); }
      });
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    form.addEventListener("input", function () {
      var oldRate = P.rate.slice(), oldSched = P.sched;
      read();
      if (P.sched !== oldSched) restart();   // another scheduler: start again with empty queues
      for (var f = 1; f <= 3; f++) {
        if (P.rate[f] <= 0) S.next[f] = Infinity;
        else if (S.next[f] === Infinity || P.rate[f] !== oldRate[f]) S.next[f] = S.now + 1 / P.rate[f];
      }
      if (!P.sw) {
        // no limit any more: the pipeline takes every waiting packet at once
        S.pipeEvt = Infinity;
        while (S.inq.length) { var p = S.inq.shift(); S.cur.w[p.f] += S.now - p.t; S.cur.wn[p.f]++; toQueue(p); }
      } else if (S.inq.length && S.pipeEvt === Infinity) {
        S.pipeEvt = Math.max(S.now, S.pipeFree);
      }
      if (!S.busy) tryPort();
      setPreset(null);
      draw(true);
    });

    plot.addEventListener("pointermove", function (e) {
      var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * CW, n = S.bins.length;
      hoverBack = !n || x < CX0 - 8 || x > CX1 + 8 ? null
        : Math.max(0, Math.min(n - 1, Math.round((CX1 - x) / ((CX1 - CX0) / (NBINS - 1)))));
      drawChart();
    });
    plot.addEventListener("pointerleave", function () { hoverBack = null; drawChart(); });
    plot.addEventListener("focus", function () { if (hoverBack === null) hoverBack = 0; drawChart(); });
    plot.addEventListener("blur", function () { hoverBack = null; drawChart(); });
    plot.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") hoverBack = Math.min(Math.max(0, S.bins.length - 1), (hoverBack || 0) + 1);
      else if (e.key === "ArrowRight") hoverBack = Math.max(0, (hoverBack || 0) - 1);
      else if (e.key === "Escape") hoverBack = null;
      else return;
      e.preventDefault();
      drawChart();
    });

    applyPreset("starve");
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { visible = en.isIntersecting; sync(); });
      }, { threshold: 0.15 }).observe(root);
    } else {
      visible = true;
      sync();
    }
    sync();
  }

  // ---------- wire up ----------
  var defs = { "switch": chapterSwitch, pipeline: chapterPipeline, queues: chapterQueues, pifo: chapterPifo, tree: chapterTree,
    hpfq: chapterHpfq, shaping: chapterShaping, approx: chapterApprox, headers: chapterHeaders };
  Array.prototype.forEach.call(document.querySelectorAll("[data-player]"), function (root) {
    var def = defs[root.getAttribute("data-player")];
    if (!def) return;
    if (root.getAttribute("data-player") === "headers") root.setAttribute("data-mode", "before");
    var player = root._player = new Player(root, def);
    Array.prototype.forEach.call(root.querySelectorAll(".mode-toggle [data-mode]"), function (btn, _, all) {
      btn.addEventListener("click", function () {
        root.setAttribute("data-mode", btn.getAttribute("data-mode"));
        Array.prototype.forEach.call(all, function (b) { b.setAttribute("aria-pressed", b === btn ? "true" : "false"); });
        player.go(player.i);
      });
    });
  });

  // ---------- chapter 4, beyond one PIFO: one tab per walkthrough ----------
  // A hidden player stops; shown again, it plays from its step. A link to a
  // panel (#ch4-hpfq) opens its tab.
  var tabBox = document.querySelector(".sched-tabs");
  if (tabBox) {
    var tabs = Array.prototype.slice.call(tabBox.querySelectorAll('[role="tab"]'));
    // the panels are tab panels only with the script; without it they follow each other
    tabs.forEach(function (t) {
      var panel = $(t.getAttribute("aria-controls"));
      if (!panel) return;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", t.id);
      panel.tabIndex = 0;
    });
    var selectTab = function (tab) {
      tabs.forEach(function (t) {
        var on = t === tab, panel = $(t.getAttribute("aria-controls"));
        t.setAttribute("aria-selected", on ? "true" : "false");
        t.tabIndex = on ? 0 : -1;
        if (!panel) return;
        var pl = panel.querySelector("[data-player]"), player = pl && pl._player, was = panel.hidden;
        if (!on && !was && player) player.suspend();
        panel.hidden = !on;
        if (on && was && player) player.resume();
      });
    };
    tabs.forEach(function (tab, i) {
      tab.addEventListener("click", function () {
        selectTab(tab);
        if (window.history && history.replaceState) history.replaceState(null, "", "#" + tab.getAttribute("aria-controls"));
      });
      tab.addEventListener("keydown", function (e) {
        var j = null;
        if (e.key === "ArrowRight") j = (i + 1) % tabs.length;
        if (e.key === "ArrowLeft") j = (i - 1 + tabs.length) % tabs.length;
        if (e.key === "Home") j = 0;
        if (e.key === "End") j = tabs.length - 1;
        if (j !== null) { e.preventDefault(); tabs[j].focus(); tabs[j].click(); }
      });
    });
    var tabFromHash = function () {
      var id = location.hash.slice(1);
      for (var k = 0; k < tabs.length; k++) {
        if (tabs[k].getAttribute("aria-controls") === id) {
          selectTab(tabs[k]);
          var f = document.activeElement;                      // focus in a panel just hidden: to the tab
          if (f && f.closest && f.closest(".sched-panel[hidden]")) tabs[k].focus();
          tabBox.scrollIntoView({ block: "start" });
          return true;
        }
      }
      return false;
    };
    if (!tabFromHash()) selectTab(tabs[0]);
    window.addEventListener("hashchange", tabFromHash);
  }

  var sandbox = document.getElementById("qsim");
  if (sandbox) initSandbox(sandbox);
})();

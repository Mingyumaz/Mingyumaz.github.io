// A visual walkthrough, not a simulator clock. One clock drives the packet and the glyphs.
(() => {
  'use strict';
  const bench = document.querySelector('.bench');
  if (!bench || !window.IntersectionObserver) return;
  const get = selector => bench.querySelector(selector);
  const parts = [get('.controller'), ...[...bench.querySelectorAll('.chip')].reverse()];
  const stations = bench.querySelectorAll('.station');
  const packet = get('.packet');
  const command = get('.command');
  const pause = get('.pause');
  const replay = get('.replay');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // Presentation times only. The control path is outside the recurring cycle.
  const init = 1400, inspectDuration = 1700;
  const scope = get('.scope'), caption = get('.readout strong'), operation = get('.readout span');
  const stages = [
    ['Control plane', 'Install table entry', '.lookup'],
    ['Parser', 'Extract headers', '.frame-fields'],
    ['Ingress', 'Match → action', '.lookup'],
    ['Queues', 'Enqueue → dequeue', '.buffer'],
    ['Egress', 'Process for port 1', '.route'],
    ['Deparser', 'Emit headers', '.frame-fields'],
    ['Host A', 'Send frame', '.frame-fields'],
    ['Host B', 'Receive frame', '.frame-fields']
  ];
  // [duration, stage, x, y] along the projected rail. X/Y are the end position.
  const steps = [
    [400,6,126,279], [340,6,172,256], [1050,1,172,256],
    [465,1,276,204], [1060,2,276,204], [465,2,380,152],
    [1620,3,380,152], [465,3,484,100], [950,4,484,100],
    [465,4,588,48], [1040,5,588,48], [340,5,641,21.5],
    [440,7,709,42], [550,7,709,42]
  ];
  const cycle = steps.reduce((sum, step) => sum + step[0],0);
  const clamp = f => Math.max(0, Math.min(1, f));
  const move = (el,x,y) => { el.style.transform = 'translate('+x+'px,'+y+'px)'; };
  const lookup = get('.match-row'), track = [...bench.querySelectorAll('.fifo rect')];
  const dial = get('.dial'), split = get('.unpack'), hit = get('.match');
  const arrow = get('.forward'), pack = get('.pack'), out = get('.out-cell');
  const lower = get('.middle-layer'), upper = get('.top-layer');
  const eth = get('.eth'), body = get('.body'), payload = get('.payload'), ether = get('.ether');
  let frame = 0, last = null, elapsed = 0, visible = false, paused = false;
  let hover = null, pinned = null, focus = null, inspected = null, since = 0;
  let previous = -1;

  // The SVG paints back to front. Native selectors follow packet order.
  const picks = parts.slice(1).map((part,k) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = part.dataset.part;
    button.setAttribute('aria-label', part.dataset.part + ' — ' + stages[k+1][1]);
    button.addEventListener('click',() => select(k+1));
    button.addEventListener('focus',() => {
      if (button.matches(':focus-visible')) { focus = k+1; update(); }
    });
    button.addEventListener('blur',() => { focus = null; update(); });
    get('.stage-picks').appendChild(button);
    return button;
  });
  function stage(i) {
    if (i === previous) return;
    if (previous >= 0) glyph(previous,0);
    previous = i;
    const [name, action, selector] = stages[i];
    caption.textContent = name;
    operation.textContent = action;
    scope.dataset.step = i;
    picks.forEach((b,k) => b.classList.toggle('current',k+1===i));
    scope.querySelector('.shown')?.classList.remove('shown');
    get(selector).classList.add('shown');
    parts.forEach((part,index) => part.classList.toggle('lit', index === i));
    stations.forEach((station,index) => station.classList.toggle('lit', index+6 === i));
  }

  function glyph(i, p) {
    const wave = Math.sin(Math.PI*p);
    const expand = i === 1 ? clamp(p*1.6) : i === 5 ? clamp(1-p*1.6) : i>=2 && i<=4 ? 1 : 0;
    move(ether, 7*expand, -3.5*expand);
    move(payload, -7*expand, 3.5*expand);
    move(eth, -12*expand, 0);
    move(body, 9*expand, 0);
    switch (i) {
      case 0:
        move(dial,8*wave,0);
        move(lookup,0,0);
        lookup.style.opacity = clamp(2*p);
        break;
      case 1:
        split.style.transform = 'scaleX('+(1+.23*wave)+')';
        break;
      case 2: {
        const row = p < .27 ? -1 : p < .53 ? 1 : 0;
        lookup.style.opacity = 1;
        move(lookup,0,row*19);
        move(hit,0,row*12);
        break;
      }
      case 3: {
        // The highlighted frame arrives behind two others and leaves last.
        const enter = clamp(p*5);
        const first = clamp((p-.25)/.18), second = clamp((p-.49)/.18);
        const send = clamp((p-.78)/.22);
        move(track[0],50*first,0);
        move(track[1],54*first+50*second,0);
        move(track[2],(enter-1)*32+54*(first+second)+74*send,0);
        track[0].style.opacity = 1-clamp(first*1.6);
        track[1].style.opacity = 1-clamp(second*1.6);
        track[2].style.opacity = enter*(1-send);
        move(upper,0,-10*enter*(1-first));
        move(lower,0,-5*enter*(1-second));
        break;
      }
      case 4:
        move(arrow,5*wave,0);
        move(out,130*p,0);
        break;
      case 5: pack.style.transform = 'scaleX('+(1-.32*wave)+')'; break;
    }
  }

  function draw() {
    const still = reduced.matches;
    const t = (elapsed - init) % cycle;
    const manual = inspected != null;
    const phase = manual ? (still || paused ? .72 : Math.min(1, since/inspectDuration)) : clamp(elapsed/init);
    const setup = manual ? inspected === 0 : t < 0 && !still;
    command.style.opacity = setup && !still ? Math.min(1,6*phase,6*(1-phase)) : 0;
    if (setup) {
      stage(0);
      glyph(0,phase);
      move(command,126+150*clamp(phase*1.8),90+75*clamp(phase*1.8)+98*clamp((phase-.56)/.44));
      packet.style.opacity = 0;
      return;
    }
    if (manual) {
      stage(inspected);
      glyph(inspected, inspected === 3 ? Math.min(phase, .47) : phase);
      move(packet,172+104*(inspected-1),256-52*(inspected-1));
      packet.style.opacity = 1;
      return;
    }
    if (still) {
      stage(6); glyph(6,0);
      packet.style.opacity = 0;
      return;
    }
    let x = 52, y = 242, local = t;
    for (const [duration,i,u,v] of steps) {
      if (local < duration) {
        const f = local/duration;
        stage(i);
        glyph(i,u===x && y===v ? f : 1);
        move(packet,x+(u-x)*f,y+(v-y)*f);
        packet.style.opacity = clamp(Math.min(t,cycle-510-t)/170);
        break;
      }
      x=u; y=v; local-=duration;
    }
  }


  function running() {
    return visible && !document.hidden && !reduced.matches && !paused &&
      (inspected == null || since < inspectDuration);
  }
  function tick(now) {
    frame = 0;
    if (!running()) return;
    const dt = last == null ? 0 : Math.min(now-last,80);
    last = now;
    if (inspected == null) elapsed += dt;
    else since += dt;
    draw();
    if (running()) frame = requestAnimationFrame(tick);
  }
  function update() {
    const next = hover ?? focus ?? pinned;
    if (next !== inspected) {
      inspected = next;
      since = 0;
    }
    cancelAnimationFrame(frame);
    last = null;
    const stopped = paused || pinned != null;
    pause.classList.toggle('stopped', stopped);
    pause.setAttribute('aria-label', pause.title = stopped ? 'Resume animation' : 'Pause animation');
    picks.forEach((b,k) => b.setAttribute('aria-pressed',String(k+1===pinned)));
    parts.forEach((el,i) => el.setAttribute('aria-pressed',String(i===pinned)));
    draw();
    if (running()) frame = requestAnimationFrame(tick);
  }
  function clear() { hover = focus = pinned = null; }
  function select(i) {
    if (pinned === i) clear();
    else { pinned = i; since = 0; }
    update();
  }
  parts.forEach((part,i) => {
    part.setAttribute('role','button');
    part.setAttribute('tabindex',i ? '-1' : '0');
    part.setAttribute('aria-label',part.dataset.part + ' — ' + stages[i][1]);
    part.addEventListener('pointerenter',e => {
      if (e.pointerType === 'mouse') { hover = i; update(); }
    });
    part.addEventListener('pointerleave',() => { hover = null; update(); });
    part.addEventListener('focus',() => {
      if (part.matches(':focus-visible')) { focus = i; update(); }
    });
    part.addEventListener('blur',() => { focus = null; update(); });
    part.addEventListener('click',() => select(i));
    part.addEventListener('keydown',e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) select(i);
      }
    });
  });
  document.addEventListener('keydown',e => {
    if (e.key === 'Escape' && inspected != null) { clear(); update(); }
  });
  document.addEventListener('pointerdown',e => {
    if (pinned != null && !bench.contains(e.target)) { clear(); update(); }
  });
  pause.addEventListener('click',() => {
    paused = pinned == null && !paused;
    clear(); update();
  });
  replay.addEventListener('click',() => {
    clear(); paused = false; elapsed = 0; update();
  });
  reduced.addEventListener('change',update);
  document.addEventListener('visibilitychange',update);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }).observe(get('.circuit'));
  if (!reduced.matches && !document.hidden && window.scrollY === 0) {
    const hero = bench.closest('.hero');
    hero.classList.add('entering');
    setTimeout(() => hero.classList.remove('entering'), 750);
  }
  bench.classList.add('interactive');
  update();
})();

// ================= phones and tablets: touch controls =================
// Tap: select, or give the selected men an order. Drag: move the map. Hold, then drag: box-select.
// Hold and let go: order (rally point for a building). Two fingers: pinch to zoom, twist to turn, drag to move.
const TOUCH = { on: false, pts: new Map(), mode: null, sx: 0, sy: 0, lx: 0, ly: 0, holdT: 0, pinch: null, lastTap: { t: 0, x: -99, y: -99 }, vel: { x: 0, z: 0 }, lastMove: 0, tipT: 0, barSig: '', hinted: {} };
const tl = (desk, touch) => TOUCH.on ? touch : desk;

function touchMode(on) {
  if (TOUCH.on === on) return;
  TOUCH.on = on;
  document.body.classList.toggle('touch', on);
  UI.cmdSig = '';
  if (typeof refreshPanel === 'function' && G.teams && G.teams.length) refreshPanel(true);
}
function vib(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (_) { } }
function tring(x, y, cls) {
  const r = $('#tring'); if (!r) return;
  if (!cls) { r.className = ''; return; }
  r.style.left = x + 'px'; r.style.top = y + 'px';
  r.className = ''; void r.offsetWidth; r.className = cls;
}
// move the camera so the ground under (ax, ay) ends up under (bx, by)
function dragGround(ax, ay, bx, by) {
  const a = groundAt(ax, ay), b = groundAt(bx, by);
  if (!a || !b) return null;
  let dx = a.x - b.x, dz = a.z - b.z;
  const cap = CAM.dist * 0.6, m = hyp(dx, dz);
  if (m > cap) { dx *= cap / m; dz *= cap / m; }
  CAM.tx += dx; CAM.tz += dz; clampCam();
  return { x: dx, z: dz };
}
function touchPts() { return [...TOUCH.pts.values()]; }
function pinchState() {
  const [p, q] = touchPts();
  return { d: Math.max(20, hyp(q.x - p.x, q.y - p.y)), a: Math.atan2(q.y - p.y, q.x - p.x), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 };
}
function touchBlocked() { return G.over && !UI.watch; }

function touchTap(x, y) {
  UI.mouse.x = x; UI.mouse.y = y;
  if (UI.place) {
    // tap on the outline builds it, a tap anywhere else moves the outline there
    const p = UI.place, d = BT[p.type], g = groundAt(x, y);
    const onIt = g && p.tx !== undefined && g.x >= p.tx - 0.6 && g.x <= p.tx + d.w + 0.6 && g.z >= p.tz - 0.6 && g.z <= p.tz + d.h + 0.6;
    if (onIt) { confirmPlace(false); return; }
    UI.mouse.x = x; UI.mouse.y = y; updatePlaceFromMouse(); sfx('click');
    return;
  }
  if (UI.amode) { attackMoveTo(x, y); UI.amode = false; UI.cmdSig = ''; refreshPanel(true); return; }
  const now = performance.now();
  const dbl = now - TOUCH.lastTap.t < 340 && hyp(x - TOUCH.lastTap.x, y - TOUCH.lastTap.y) < 28;
  TOUCH.lastTap = { t: dbl ? 0 : now, x, y };
  const hit = pickAt(x, y);
  const units = mine();
  if (dbl && hit && hit.kind === 'u' && hit.team === 0) { clickSelect(x, y, false, true); return; }
  if (units.length) {
    const workers = units.every(u => u.d.cls === 'worker');
    if (hit && hit.kind === 'u' && hit.team === 0) {
      if (units.includes(hit)) smartCommand(x, y, false); // tapping inside the selected regiment moves it there
      else clickSelect(x, y, false, false);
      return;
    }
    if (hit && hit.kind === 'b' && hit.team === 0) {
      const job = !hit.done || hit.hp < hit.maxhp || (hit.type === 'farm' && !hit.farmer);
      if (workers && job) smartCommand(x, y, false); else clickSelect(x, y, false, false);
      return;
    }
    smartCommand(x, y, false);
    return;
  }
  clickSelect(x, y, false, dbl);
}
function touchHold(x, y) {
  // held still and let go: the "right click"
  UI.mouse.x = x; UI.mouse.y = y;
  const bsel = UI.sel.length === 1 && UI.sel[0].kind === 'b' && UI.sel[0].team === 0;
  if (mine().length || bsel) smartCommand(x, y, false);
  else clickSelect(x, y, false, false);
}

function setupTouch() {
  const cv = $('#game');
  const opt = { passive: false };
  cv.addEventListener('touchstart', e => {
    e.preventDefault();
    touchMode(true); ensureAudio();
    for (const t of e.changedTouches) TOUCH.pts.set(t.identifier, { x: t.clientX, y: t.clientY });
    if (touchBlocked()) return;
    TOUCH.vel.x = TOUCH.vel.z = 0;
    clearTimeout(TOUCH.holdT);
    if (TOUCH.pts.size === 1) {
      const t = e.changedTouches[0];
      TOUCH.mode = 'pending'; TOUCH.sx = TOUCH.lx = t.clientX; TOUCH.sy = TOUCH.ly = t.clientY;
      tring(t.clientX, t.clientY, 'go');
      TOUCH.holdT = setTimeout(() => {
        if (TOUCH.mode !== 'pending') return;
        TOUCH.mode = 'box';
        UI.box = { x0: TOUCH.sx, y0: TOUCH.sy, x1: TOUCH.sx, y1: TOUCH.sy, active: false, shift: false };
        tring(TOUCH.sx, TOUCH.sy, 'box'); vib(12);
      }, 380);
    } else if (TOUCH.pts.size === 2) {
      UI.box = null; tring(0, 0, '');
      const s = pinchState();
      TOUCH.mode = 'pinch';
      TOUCH.pinch = { d0: s.d, a0: s.a, dist0: CAM.tdist, yaw0: CAM.tyaw, mx: s.mx, my: s.my, twist: false };
    }
  }, opt);
  cv.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) if (TOUCH.pts.has(t.identifier)) TOUCH.pts.set(t.identifier, { x: t.clientX, y: t.clientY });
    if (touchBlocked() || !TOUCH.mode) return;
    const p = touchPts()[0]; if (!p) return;
    if (TOUCH.mode === 'pending' && hyp(p.x - TOUCH.sx, p.y - TOUCH.sy) > 10) { TOUCH.mode = 'pan'; clearTimeout(TOUCH.holdT); tring(0, 0, ''); }
    if (TOUCH.mode === 'pan') {
      const d = dragGround(TOUCH.lx, TOUCH.ly, p.x, p.y);
      const now = performance.now(), dt = Math.max(8, now - TOUCH.lastMove) / 1000;
      if (d) { TOUCH.vel.x = TOUCH.vel.x * 0.4 + d.x / dt * 0.6; TOUCH.vel.z = TOUCH.vel.z * 0.4 + d.z / dt * 0.6; }
      TOUCH.lastMove = now; TOUCH.lx = p.x; TOUCH.ly = p.y;
    } else if (TOUCH.mode === 'box') {
      UI.box.x1 = p.x; UI.box.y1 = p.y;
      if (hyp(UI.box.x1 - UI.box.x0, UI.box.y1 - UI.box.y0) > 8) { UI.box.active = true; tring(0, 0, ''); }
    } else if (TOUCH.mode === 'pinch' && TOUCH.pts.size >= 2) {
      const s = pinchState(), P = TOUCH.pinch;
      CAM.tdist = clamp(P.dist0 * P.d0 / s.d, CAM.minD, CAM.maxD);
      let da = s.a - P.a0; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
      if (!P.twist && Math.abs(da) > 0.14) { P.twist = true; P.a0 = s.a; P.yaw0 = CAM.tyaw; da = 0; }
      if (P.twist) CAM.tyaw = P.yaw0 + da;
      dragGround(P.mx, P.my, s.mx, s.my);
      P.mx = s.mx; P.my = s.my;
    }
  }, opt);
  const end = (e, cancel) => {
    e.preventDefault();
    const was = TOUCH.mode;
    for (const t of e.changedTouches) TOUCH.pts.delete(t.identifier);
    clearTimeout(TOUCH.holdT); tring(0, 0, '');
    if (touchBlocked()) { TOUCH.mode = null; UI.box = null; return; }
    const t = e.changedTouches[0];
    if (TOUCH.pts.size === 0) {
      TOUCH.mode = null;
      if (cancel) { UI.box = null; return; }
      if (was === 'pending') touchTap(t.clientX, t.clientY);
      else if (was === 'box') {
        const b = UI.box; UI.box = null;
        if (b && b.active) boxSelect(b, false); else touchHold(TOUCH.sx, TOUCH.sy);
      } else if (was === 'pan') {
        if (performance.now() - TOUCH.lastMove > 90) TOUCH.vel.x = TOUCH.vel.z = 0; // finger stopped before lifting
      } else TOUCH.vel.x = TOUCH.vel.z = 0;
    } else if (TOUCH.pts.size === 1) {
      // one finger left after a pinch: keep moving the map with it
      const p = touchPts()[0];
      TOUCH.mode = 'pan'; TOUCH.lx = p.x; TOUCH.ly = p.y; TOUCH.lastMove = performance.now(); TOUCH.vel.x = TOUCH.vel.z = 0;
    }
  };
  cv.addEventListener('touchend', e => end(e, false), opt);
  cv.addEventListener('touchcancel', e => end(e, true), opt);

  // minimap: touch or slide a finger to look there
  const mini = $('#mini');
  const look = t => { const r = mini.getBoundingClientRect(); const p = miniToWorld((t.clientX - r.left) / r.width * mini.width, (t.clientY - r.top) / r.height * mini.height); centerOn(p.x, p.z); };
  mini.addEventListener('touchstart', e => { e.preventDefault(); touchMode(true); ensureAudio(); look(e.changedTouches[0]); TOUCH.vel.x = TOUCH.vel.z = 0; }, opt);
  mini.addEventListener('touchmove', e => { e.preventDefault(); look(e.touches[0]); }, opt);

  $('#tb-ok').addEventListener('click', () => { if (UI.place) { updatePlaceFromMouse(); confirmPlace(false); } });
  $('#tb-x').addEventListener('click', () => { UI.place = null; UI.amode = false; UI.cmdSig = ''; refreshPanel(true); sfx('click'); });
  $('#tb-desel').addEventListener('click', () => { setSel([]); UI.inspect = null; refreshPanel(true); sfx('click'); });
  document.addEventListener('touchstart', () => touchMode(true), { passive: true, capture: true });
  document.addEventListener('gesturestart', e => e.preventDefault());
}
function touchTip(c) {
  const t = $('#tip'); t.innerHTML = cmdTip(c); t.hidden = false; UI.tipFor = c; TOUCH.tipT = performance.now();
}
function touchFrame(dt) {
  if (!TOUCH.on || attract) return;
  // the map glides on a little after a flick
  if (!TOUCH.mode && (TOUCH.vel.x || TOUCH.vel.z)) {
    CAM.tx += TOUCH.vel.x * dt; CAM.tz += TOUCH.vel.z * dt; clampCam();
    const k = Math.exp(-dt * 5.5); TOUCH.vel.x *= k; TOUCH.vel.z *= k;
    if (hyp(TOUCH.vel.x, TOUCH.vel.z) < 0.4) TOUCH.vel.x = TOUCH.vel.z = 0;
  }
  if (UI.place) updatePlaceFromMouse();
  if (TOUCH.tipT && performance.now() - TOUCH.tipT > 2800) { $('#tip').hidden = true; UI.tipFor = null; TOUCH.tipT = 0; }
  const sig = (UI.place ? 'p' : '') + (UI.amode ? 'a' : '') + (UI.sel.length || UI.inspect ? 's' : '') + ($('#bar').hidden ? 'h' : '');
  if (sig !== TOUCH.barSig) {
    TOUCH.barSig = sig;
    const hid = $('#bar').hidden;
    $('#tbar').hidden = hid || !(UI.place || UI.amode || UI.sel.length || UI.inspect);
    $('#tb-ok').hidden = !UI.place;
    $('#tb-x').hidden = !(UI.place || UI.amode);
    $('#tb-desel').hidden = !!(UI.place || UI.amode) || !(UI.sel.length || UI.inspect);
    $('#tb-x').textContent = UI.amode ? 'Cancel attack' : 'Cancel';
  }
}
function touchHint(key, msg) {
  if (!TOUCH.on || TOUCH.hinted[key]) return;
  TOUCH.hinted[key] = true; toast(msg);
}

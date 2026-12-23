// Две банды (этап 9): «Кобры» держат Старый рынок, «Акулы» — Доки. Стоят кучками на тротуарах своего района.
// Чужака пешком сперва окликают («Эй! Это район Кобр!»), торчит рядом или целится в них — нападают всей кучкой
// и соседней тоже. Обидчика помнят, пока он не уйдёт далеко; убитые через время снова стоят на своих местах.
import { blocks, ISLANDS, HZ, SW, surface, groundY, queryColliders } from './map.js';
import { randomLook } from './people.js';
import { rng } from './geom.js';

// rows — ряды кварталов материка (район); cast — главарь (модель Tripo); top, bottom — цвета остальных; lines — реплики
export const GANGS = [
  { id: 'cobra', name: 'Кобры', area: 'Старый рынок', rows: [2, 3], cast: 'thug1', top: 0x8fdc3a, bottom: 0x2a2a30, hat: 'cap', hatCol: 0x2f7a34, lines: ['gang1_a', 'gang1_b'], col: '#8fdc3a', seed: 31 },
  { id: 'shark', name: 'Акулы', area: 'Доки', rows: [4, 5], cast: 'thug2', top: 0x9a5ad8, bottom: 0x9a5ad8, hat: null, hatCol: 0x9a5ad8, lines: ['gang2_a', 'gang2_b'], col: '#b07aff', seed: 57 },
];
// groups — кучек на банду; size — человек в кучке; warn — с какого расстояния окликают; close — ближе этого и дольше closeT —
// нападают; calm — на сколько отойти и сколько не возвращаться, чтобы забыли; back — через сколько убитые снова на месте
export const GANG = { groups: 3, size: 3, warn: 9, close: 3.4, closeT: 3.2, aim: 11, hp: 70, calm: 80, calmT: 14, back: 55, ring: 1.15, cash: [25, 90], callR: 46 };
const BLOCKERS = { b: 1, lamp: 1, palm: 1, tree: 1, booth: 1, post: 1, pot: 1, planter: 1, bench: 1, bin: 1, hydrant: 1, table: 1, scooter: 1, stall: 1 };

// где стоят кучки: середины сторон кварталов района, на тротуаре, подальше друг от друга и от препятствий
export function gangSpots(G, n) {
  const R = rng(G.seed), I = ISLANDS.find(q => q.id === 'W'), cand = [], cq = [];
  for (const b of blocks) {
    if (b.isl !== 'W' || !G.rows.includes(b.j)) continue;
    const o = SW * 0.5;
    for (const [x, z, a] of [[b.cx, b.z0 - o, Math.PI], [b.cx, b.z1 + o, 0], [b.x0 - o, b.cz, -Math.PI / 2], [b.x1 + o, b.cz, Math.PI / 2]]) {
      if (x < I.x0 + 4 || x > I.x1 - 4 || z < HZ[G.rows[0]] - 2 || z > HZ[G.rows[1] + 1] + 2) continue;
      if (surface(x, z) !== 'walk') continue;
      let ok = true; for (const c of queryColliders(x, z, 2.2, cq)) { if (!BLOCKERS[c.tag]) continue; const cx = c.t === 1 ? c.x : (c.x0 + c.x1) / 2, cz = c.t === 1 ? c.z : (c.z0 + c.z1) / 2, d = c.t === 1 ? Math.hypot(cx - x, cz - z) - c.r : Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)); if (d < 1.6) { ok = false; break; } }
      if (ok) cand.push({ x, z, a, k: R() });
    }
  }
  cand.sort((p, q) => p.k - q.k);
  const out = [];
  for (const c of cand) { if (out.every(o => Math.hypot(o.x - c.x, o.z - c.z) > 38)) out.push(c); if (out.length >= n) break; }
  return out;
}

export class Gangs {
  constructor(game) {
    this.g = game; this.list = []; this.t = 0; this.R = rng(8080);
    for (const G of GANGS) {
      const gang = { ...G, hostile: false, calmT: 0, said: false, groups: [], members: [], why: '' };
      for (const s of gangSpots(G, GANG.groups)) gang.groups.push({ x: s.x, z: s.z, a: s.a, members: [], warnCd: 0, closeT: 0 });
      this.list.push(gang);
    }
    this.stats = { warned: 0, fights: 0, down: 0 };
  }
  // люди появляются, когда игра собрана (нужны people и foes)
  spawn() {
    if (this.spawned) return; this.spawned = true;
    const g = this.g;
    for (const gang of this.list) gang.groups.forEach((grp, gi) => {
      for (let k = 0; k < GANG.size; k++) {
        const an = grp.a + k * Math.PI * 2 / GANG.size + 0.4, x = grp.x + Math.sin(an) * GANG.ring, z = grp.z + Math.cos(an) * GANG.ring;
        const lead = k === 0, R = rng(gang.seed * 97 + gi * 13 + k);
        const look = lead ? randomLook(R, { cast: gang.cast, legs: 'pants', bag: null, hat: null, glasses: false })
          : randomLook(R, { cast: 'guy', legs: 'pants', top: gang.top, bottom: gang.bottom, hat: k === 1 ? gang.hat : null, hatCol: gang.hatCol, bag: null, glasses: R() < 0.5, sleeves: false });
        const p = g.people.add({ x, z, a: an + Math.PI, y: groundY(x, z), look, seed: 9000 + gang.seed * 31 + gi * 7 + k });
        if (!p) continue;
        p.acts = lead ? ['fold', 'talk', 'look'] : ['talk', 'relax', 'look', 'fold'];
        const gun = lead ? 'pistol' : k === 1 ? 'bat' : (R() < 0.5 ? 'pistol' : 'bat');
        const a = g.foes.add(p, { kind: 'gang', team: gang.id, hp: GANG.hp, gun, range: gun === 'pistol' ? 14 : 0, leash: 70, cash: GANG.cash[0] + Math.floor(R() * (GANG.cash[1] - GANG.cash[0])),
          onHurt: (q, cause) => cause !== 'choke' && this.provoke(gang, cause === 'car' ? 'car' : 'hurt', q), onDown: (q, cause) => this.downed(gang, q, cause) });
        a.gang = gang; a.grp = grp; grp.members.push(a); gang.members.push(a);
      }
    });
  }
  of(id) { return this.list.find(q => q.id === id) || null; }
  // напасть: why — 'close' (торчал рядом), 'aim' (целился), 'shots' (стрелял рядом), 'hurt', 'car'
  provoke(gang, why, by = null) {
    if (!gang) return;
    const g = this.g;
    if (!gang.hostile) {
      gang.hostile = true; gang.why = why; this.stats.fights++;
      const sp = by && by.st !== 'down' ? by : gang.members.find(a => a.st !== 'down');
      if (sp) g.say(gang.lines[1], sp.p.x, sp.p.z, 1);
      g.ui.toast(`«${gang.name}» взялись за вас!`, 2.4, 'bad');
    }
    gang.calmT = 0;
    const h = g.hero;
    for (const a of gang.members) if (a.st !== 'down' && Math.hypot(a.p.x - h.x, a.p.z - h.z) < GANG.callR) a.hostile = true;
  }
  downed(gang, a, cause) {
    const g = this.g; this.stats.down++; g.S.stats.kills++; g.S.stats.gangs = (g.S.stats.gangs || 0) + 1;
    if (cause !== 'choke') g.police.crime('kill', a.p.x, a.p.z);
    if (a.cash > 0) g.pickups.add('cash', a.p.x, a.p.z, { val: a.cash, life: 50 });
    if (a.gun === 'pistol' && this.R() < 0.5) g.pickups.add('pistol', a.p.x + 0.4, a.p.z, { val: 8, life: 45 });
    if (cause !== 'choke') this.provoke(gang, cause === 'car' ? 'car' : 'hurt'); // тихий захват: остальные узнают, только если увидели (этап 25)
  }
  // выстрел или взрыв в точке: банда рядом считает, что это по ней
  noise(x, z, r) { for (const gang of this.list) if (gang.members.some(a => a.st !== 'down' && Math.hypot(a.p.x - x, a.p.z - z) < r)) this.provoke(gang, 'shots'); }
  update(dt, h, aim) {
    if (!this.spawned) return;
    const g = this.g; this.t += dt;
    for (const gang of this.list) {
      let nearAll = 1e9;
      for (const grp of gang.groups) {
        grp.warnCd -= dt;
        let d = 1e9; for (const a of grp.members) if (a.st !== 'down') d = Math.min(d, Math.hypot(a.p.x - h.x, a.p.z - h.z));
        nearAll = Math.min(nearAll, d);
        if (gang.hostile) continue;
        const foot = h.foot && !h.down && !h.swim, close = foot && d < GANG.warn;
        for (const a of grp.members) a.watch = close;
        if (!close) { grp.closeT = Math.max(0, grp.closeT - dt); continue; }
        // окликнули: раз в полминуты на кучку
        if (grp.warnCd <= 0) { grp.warnCd = 28; const sp = grp.members.find(a => a.st !== 'down'); if (sp) g.say(gang.lines[0], sp.p.x, sp.p.z, 1); this.stats.warned++; if (!gang.said) { gang.said = true; g.ui.toast(`Район «${gang.name}»: чужим здесь не рады`, 2.8, 'bad'); } }
        if (d < GANG.close) { grp.closeT += dt; if (grp.closeT > GANG.closeT) { this.provoke(gang, 'close'); continue; } }
        // ствол в их сторону
        if (h.armed && aim && h.aimHold > 0) for (const a of grp.members) { if (a.st === 'down') continue; const rx = a.p.x - h.x, rz = a.p.z - h.z, l = Math.hypot(rx, rz); if (l < GANG.aim && (rx * aim.x + rz * aim.z) / (l || 1) > 0.94) { this.provoke(gang, 'aim', a); break; } }
      }
      // забыли: герой далеко и долго не возвращался (или его увезли)
      if (gang.hostile) {
        if (nearAll > GANG.calm || h.down) { gang.calmT += dt; if (gang.calmT > (h.down ? 3 : GANG.calmT)) { gang.hostile = false; for (const a of gang.members) a.hostile = false; } } else gang.calmT = 0;
        for (const a of gang.members) if (a.st !== 'down' && !a.hostile && Math.hypot(a.p.x - h.x, a.p.z - h.z) < GANG.callR * 0.7) a.hostile = true;
      }
      // убитые возвращаются, когда героя рядом нет (пока идёт дело против этой банды — hold, этап 10 — не встают)
      if (!gang.hold) for (const a of gang.members) if (a.st === 'down' && a.t > GANG.back && Math.hypot(a.home.x - h.x, a.home.z - h.z) > 70) g.foes.revive(a);
    }
  }
  // для радара: члены злой банды
  blips(out) { for (const gang of this.list) if (gang.hostile) for (const a of gang.members) if (a.st !== 'down') out.push({ x: a.p.x, z: a.p.z, col: gang.col, r: 3.6, edge: false, letter: '' }); }
}

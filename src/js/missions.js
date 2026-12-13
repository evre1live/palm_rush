// Сюжет (этап 10): двадцать дел в трёх актах — данные в story.js, здесь — как идут шаги. Дело берётся у жёлтого круга:
// заказчик говорит (текст и голос), Рико отвечает; шаги идут по порядку. Погиб или задержан — дело сорвано, взять можно заново.
// В начале акта и в нескольких делах — сценка-комикс. Новые шаги этапа 10: банда (gang), отряд «Акул» (foes), главный враг (boss),
// гонка по контрольным точкам (race), слежка за машиной (tail), разбить машину (wreck), посадить человека в машину (rescue).
import { PLACES, placeById } from './plan.js';
import { PORT_SPOTS } from './lands.js';
import { DRIFT } from './carfx.js';
import { CARS } from './vehicles.js';
import { nearestEdge, surface, groundY, pushOut } from './map.js';
import { randomLook } from './people.js';
import { rng } from './geom.js';
import { MISSIONS, CAST, COMICS, actOf, lineIds, LAGOON, PORT_DROP } from './story.js';
export { MISSIONS, LAGOON, PORT_DROP };

// места, которых нет среди PLACES
export const SPOTS = { docks: { x: -108, z: 226, name: 'Доки' } };
// гонки: старт (место) и контрольные точки — снимаются на ближайшую дорогу; rk — прыть соперников (1 — предел 20 м/с на улице,
// 24 на проспекте, 30 на шоссе; перекрёстки без светофоров и очереди, повороты — как у патруля: traffic.js, racer)
export const ROUTES = {
  lighthouse: { start: 'club', pts: [[167, -76], [93, 32], [167, 76], 'light'], rk: 1 },
};
// startR — радиус старта, cpR — контрольной точки; count — отсчёт; foot — сколько секунд можно быть без машины
export const RACE = { startR: 15, cpR: 16, count: 3, foot: 10, maxT: 240 };
// слежка: фургон грузится, пока герой не подъедет ближе start; ближе near дольше spotT секунд — заметили; дальше far — потеряли;
// k — скорость машины-цели
export const TAIL = { start: 90, near: 12, far: 110, spotT: 3.5, k: 1.1, warn: 22 };
// отряды и главный враг: прочность, деньги с каждого
export const SQUAD = { hp: 70, cash: [20, 60], range: 14 };

export class Missions {
  constructor(game) {
    this.g = game; this.cur = null; this.job = null; this.R = rng(1986); this.left = []; // left — люди и машины прошлых дел: уберутся, когда героя рядом не будет
    this.placeJob();
  }
  get next() { return MISSIONS[this.g.S.mission] || null; }
  pos(at) {
    if (at == null) return null;
    if (typeof at !== 'string') return Array.isArray(at) ? { x: at[0], z: at[1] } : at;
    if (at === 'ramp') return PORT_SPOTS.ramp;
    if (at === 'drop') return this.cur && this.cur.drop;
    if (SPOTS[at]) return SPOTS[at];
    const p = placeById(at); return p ? { x: p.x, z: p.z, name: p.name, p } : null;
  }
  // жёлтый круг следующего задания: рядом с местом, где его дают
  placeJob() {
    const g = this.g, m = this.next;
    if (this.job) { const i = PLACES.indexOf(this.job); if (i >= 0) PLACES.splice(i, 1); if (this.job.ring) { g.places.group.remove(this.job.ring); this.job.ring.material.dispose(); } this.job = null; }
    if (!m || this.cur) return;
    const a = this.pos(m.at); if (!a) return;
    const nx = a.p ? a.p.nx : 0, nz = a.p ? a.p.nz : 1;
    this.job = { id: 'job', kind: 'job', name: `Задание: «${m.title}»`, x: a.x + nz * 4.4, z: a.z - nx * 4.4, nx, nz };
    PLACES.push(this.job); if (g.places) g.places.mark(this.job);
  }
  promptAt() { const m = this.next; if (!m || this.cur) return null; if (this.pre !== m.id && this.g.sound.prep(lineIds(m).in)) this.pre = m.id; // слова заказчика — раскодировать, пока герой подходит
    return this.g.hero.foot ? `${this.g.keyName('use')} — задание: «${m.title}»` : `Задание «${m.title}»: выйдите из машины`; }
  // подпись над словами заказчика: акт, номер дела
  sub(i) { const a = actOf(i); return `Акт ${['I', 'II', 'III'][a.n - 1]}. ${a.title} · Дело ${i + 1} из ${MISSIONS.length}: «${MISSIONS[i].title}»`; }
  useAt() {
    const m = this.next, g = this.g; if (!m || this.cur || !g.hero.foot) return false;
    if (g.police.stars > 0) { g.ui.toast('Сначала оторвитесь от полиции', 2.2, 'bad'); return true; }
    const i = g.S.mission, act = actOf(i), seen = g.S.seen || (g.S.seen = {}); g.sound.prep(lineIds(m).re);
    const talk = () => { const who = CAST[m.who] || CAST.miguel; g.sound.voice(lineIds(m).in); g.ui.story(who.name, m.intro, this.sub(i), () => this.start(m), null, who.col); };
    if (i === act.from && !seen[act.comic]) { seen[act.comic] = 1; g.ui.comic(COMICS[act.comic], talk); } else talk();
    return true;
  }
  start(m) {
    const g = this.g;
    this.cur = { m, i: -1, car: null, item: null, t: 0, left: 0, drift0: g.carfx ? g.carfx.total : 0, foes: [], people: [], cars: [] }; this.placeJob();
    if (m.night) g.setClock(22 * 60, 0.9);
    g.sound.play('accept'); g.sound.voice(lineIds(m).re, 1, 0.15);
    if (m.rico) g.ui.toast(`Рико: «${m.rico}»`, 2.6);
    this.advance();
  }
  step() { return this.cur ? this.cur.m.steps[this.cur.i] : null; }
  advance() {
    const c = this.cur, g = this.g; if (!c) return;
    c.i++; c.t = 0; c.spot = 0; c.warned = false;
    const s = c.m.steps[c.i];
    if (!s) return this.finish();
    if (c.i === c.m.steps.length - 1) g.sound.prep(lineIds(c.m).out); // последний шаг: слова в конце — заранее
    c.left = s.limit || 0;
    if (s.wanted && s.type !== 'take' && s.type !== 'steal') g.police.atLeast(s.wanted);
    if (s.type === 'take') { const a = this.pos(s.at); c.item = g.pickups.add(s.kind, a.x + (s.at === 'drop' ? 0 : 3), a.z + (s.at === 'drop' ? 0 : 0.6), { tag: 'job', size: 1.15 }); }
    if (s.type === 'steal') {
      const a = this.pos(s.at), p = a.p, nx = p ? p.nx : 0, nz = p ? p.nz : 1;
      // машина стоит перед входом, вдоль фасада
      const x = a.x + nx * 0.4 + nz * 5.5, z = a.z + nz * 0.4 - nx * 5.5;
      c.car = g.vehicles.spawn(s.kind, s.paint, x, z, Math.atan2(-nz, nx) + Math.PI / 2, { tag: 'job' }); c.car.keep = 1e9; c.car.alarmed = true;
    }
    if (s.type === 'evade' && g.police.stars === 0) return this.advance();
    if (s.type === 'comic') { g.ui.comic(COMICS[s.id], null); return this.advance(); } // сценка поверх игры; дело идёт дальше, пока её смотрят (игра стоит)
    if (s.type === 'gang') this.gangStart(s);
    if (s.type === 'foes' || s.type === 'boss') this.squad(s);
    if (s.type === 'race') this.raceStart(s);
    if (s.type === 'tail') this.tailStart(s);
    if (s.type === 'wreck') this.wreckStart(s);
    if (s.type === 'rescue') this.rescueStart(s);
    g.ui.objective(s.text, true); g.sound.play('offer');
  }
  // ---------- банды ----------
  gangStart(s) {
    const g = this.g, G = g.gangs.of(s.gang), c = this.cur; if (!G) return;
    const n = this.pos(s.near);
    c.groups = s.all || !n ? [...G.groups] : [G.groups.slice().sort((a, b) => Math.hypot(a.x - n.x, a.z - n.z) - Math.hypot(b.x - n.x, b.z - n.z))[0]];
    for (const grp of c.groups) for (const a of grp.members) if (a.st === 'down') g.foes.revive(a); // на месте вся кучка
    G.hold = true; c.gang = G; // пока дело идёт, убитые не встают
  }
  gangLeft() { let n = 0; for (const grp of this.cur.groups || []) for (const a of grp.members) if (a.st !== 'down') n++; return n; }
  // ---------- отряд «Акул» и главный враг ----------
  freeSpot(x, z) {
    if (surface(x, z) === 'water') return null;
    const q = { x, z }; pushOut(q, 0.45, false); if (Math.hypot(q.x - x, q.z - z) > 0.05 || surface(q.x, q.z) === 'water') return null;
    return q;
  }
  spawnFoe(x, z, a, look, gun, o = {}) {
    const g = this.g, c = this.cur, R = this.R;
    const p = g.people.add({ x, z, a, y: groundY(x, z), look, seed: 7300 + c.foes.length * 17 + (o.boss ? 999 : 0) }); if (!p) return null;
    const f = g.foes.add(p, { kind: 'job', team: 'shark', hp: o.hp || SQUAD.hp, gun, range: gun === 'pistol' ? SQUAD.range : gun === 'smg' ? 16 : 0, leash: 120, cash: SQUAD.cash[0] + Math.floor(R() * (SQUAD.cash[1] - SQUAD.cash[0])),
      onDown: (q, cause) => { g.S.stats.kills++; g.police.crime('kill', q.p.x, q.p.z); if (q.cash > 0) g.pickups.add('cash', q.p.x, q.p.z, { val: q.cash, life: 50 }); } });
    f.hostile = true; f.lx = g.hero.x; f.lz = g.hero.z; f.boss = !!o.boss; f.name = o.name || '';
    c.foes.push(f); c.people.push(p);
    return f;
  }
  squad(s) {
    const g = this.g, c = this.cur, R = this.R, at = this.pos(s.at) || { x: g.hero.x, z: g.hero.z }, ring = s.ring || [16, 24];
    const lookOf = (k) => randomLook(rng(4100 + k * 31 + c.i * 7), { cast: k === 0 && !s.boss ? 'thug2' : 'guy', legs: 'pants', top: s.look ? s.look.top : 0x9a5ad8, bottom: s.look ? s.look.bottom : 0x9a5ad8, hat: null, bag: null, glasses: R() < 0.5, sleeves: true });
    let k = 0;
    for (let tries = 0; k < s.n && tries < s.n * 14; tries++) {
      const an = R() * Math.PI * 2, r = ring[0] + R() * (ring[1] - ring[0]), q = this.freeSpot(at.x + Math.sin(an) * r, at.z + Math.cos(an) * r);
      if (!q) continue;
      this.spawnFoe(q.x, q.z, Math.atan2(at.x - q.x, at.z - q.z), lookOf(k), (s.guns || ['pistol'])[k % (s.guns || ['pistol']).length]); k++;
    }
    if (s.boss) {
      const B = s.boss; let q = null; for (let t = 0; t < 30 && !q; t++) { const an = R() * Math.PI * 2, r = 3 + R() * 6; q = this.freeSpot(at.x + Math.sin(an) * r, at.z + Math.cos(an) * r); }
      q = q || { x: at.x, z: at.z };
      const look = randomLook(rng(5150), { cast: 'suit', legs: 'pants', top: B.look.top, bottom: B.look.bottom, hat: null, bag: null, glasses: false, sleeves: true, hair: 0x2a2626 });
      c.boss = this.spawnFoe(q.x, q.z, 0, look, B.gun || 'smg', { hp: B.hp, boss: true, name: B.name });
    }
    if (s.rush) for (const f of c.foes) f.st = 'attack'; // идут к герою сразу
  }
  foesLeft() { return this.cur.foes.filter(f => f.st !== 'down').length; }
  // ---------- машины заданий: поток с целью ----------
  roadAt(at) { const p = this.pos(at); if (!p) return null; const st = nearestEdge(p.x, p.z); return st ? { e: st.e, t: st.t, x: st.px, z: st.pz } : null; }
  // машина потока на дороге у точки from, едет к точке to (brake — встать там)
  jobCar(kind, paint, from, to, o = {}) {
    const g = this.g, T = g.traffic, A = this.roadAt(from), B = this.roadAt(to); if (!A || !B) return null;
    const C = CARS[kind] || CARS.sedan, P = T.protoOf(C.model, paint, kind) || T.protos[0]; if (!P) return null;
    // в какую сторону встать: туда, откуда до цели ближе по дорогам (иначе машина сперва уедет прочь и будет разворачиваться кругом)
    const e = A.e, D = T.goalDist(B.e, B.t), fromA = o.dir != null ? o.dir : (1 - A.t) * e.len + D[e.b] <= A.t * e.len + D[e.a];
    const from0 = fromA ? e.a : e.b, s = Math.max(4, Math.min(e.len - 4, (fromA ? A.t : 1 - A.t) * e.len + (o.ds || 0)));
    const car = T.spawnCar(P, false, e, from0, s, e.lanes === 2 ? 0 : 0); if (!car) return null;
    car.job = true; car.k = o.k || 1; if (o.hp) car.hp = o.hp; car.name = o.name || '';
    if (T.people && car.seats) car.riders = [T.people.addRider(car, 0, { seed: 6200 + this.cur.cars.length * 37, look: o.look || undefined })]; // водитель за рулём
    T.setGoal(car, B.e, B.t, null, o.brake !== false);
    this.cur.cars.push(car);
    return car;
  }
  // ---------- гонка ----------
  raceStart(s) {
    const g = this.g, c = this.cur, Rt = ROUTES[s.route], st = this.roadAt(Rt.start);
    c.race = { st: 'wait', start: st, pts: Rt.pts.map(p => this.roadAt(p)).filter(Boolean), my: 0, T: 0, cd: 0, shown: 0, foot: 0, rivals: [] };
    // соперники ждут у старта: на той же дороге, чуть впереди и позади
    (s.rivals || []).forEach((r, k) => {
      const car = this.jobCar(r.kind, r.paint, Rt.start, Rt.pts[0], { ds: (k ? -9 : 9), name: r.name, brake: false });
      if (!car) return; car.halt = true; car.v = 0; car.racer = Rt.rk || 1; T_clear(g.traffic, car);
      c.race.rivals.push({ car, cp: 0, done: false, name: r.name });
    });
  }
  raceTarget() { const R = this.cur.race; if (R.st === 'wait') return { x: R.start.x, z: R.start.z, name: 'Старт гонки' }; const p = R.pts[Math.min(R.my, R.pts.length - 1)]; return { x: p.x, z: p.z, name: R.my === R.pts.length - 1 ? 'Финиш' : 'Контрольная точка' }; }
  // место героя в гонке: по числу пройденных точек и расстоянию до следующей
  racePlace() {
    const R = this.cur.race, h = this.g.hero, score = (cp, x, z) => cp * 1e5 - (R.pts[Math.min(cp, R.pts.length - 1)] ? Math.hypot(R.pts[Math.min(cp, R.pts.length - 1)].x - x, R.pts[Math.min(cp, R.pts.length - 1)].z - z) : 0);
    const me = score(R.my, h.x, h.z); let place = 1;
    for (const r of R.rivals) if (!r.out && (r.done || score(r.cp, r.car.x, r.car.z) > me)) place++;
    return place;
  }
  raceUpdate(dt, hero) {
    const g = this.g, c = this.cur, R = c.race, T = g.traffic;
    if (R.st === 'wait') {
      const d = Math.hypot(hero.x - R.start.x, hero.z - R.start.z);
      if (hero.mode === 'car' && d < RACE.startR && hero.speed < 2) { R.st = 'count'; R.cd = RACE.count; R.shown = 0; g.ui.objective('Приготовьтесь…', true); }
      return;
    }
    if (R.st === 'count') {
      R.cd -= dt; const n = Math.ceil(R.cd);
      if (n !== R.shown && n > 0) { R.shown = n; g.ui.count(String(n)); g.sound.play('click'); }
      if (R.cd <= 0) { R.st = 'go'; R.T = 0; g.ui.count('Вперёд!'); g.sound.play('offer'); for (const r of R.rivals) { r.car.halt = false; T.setGoal(r.car, R.pts[0].e, R.pts[0].t); } g.ui.objective(c.m.steps[c.i].text + ': финиш у маяка', true); }
      return;
    }
    R.T += dt;
    if (hero.mode !== 'car' && hero.mode !== 'boat') { R.foot += dt; if (R.foot > RACE.foot) return this.fail('Без машины гонку не выиграть'); } else R.foot = 0;
    const P = R.pts[R.my];
    if (P && Math.hypot(hero.x - P.x, hero.z - P.z) < RACE.cpR) { R.my++; g.sound.play(R.my >= R.pts.length ? 'mission' : 'cash'); if (R.my >= R.pts.length) { g.ui.goal(null); return this.advance(); } }
    for (const r of R.rivals) {
      if (r.done || r.out) continue;
      if (!T.cars.includes(r.car)) { r.out = true; continue; } // разбили — выбыл
      const Q = R.pts[r.cp];
      if (Math.hypot(r.car.x - Q.x, r.car.z - Q.z) < RACE.cpR - 2 || T.goalLeft(r.car) < 6) {
        r.cp++; if (r.cp >= R.pts.length) { r.done = true; return this.fail(`${r.name} пришёл первым`); }
        T.setGoal(r.car, R.pts[r.cp].e, R.pts[r.cp].t);
      }
    }
    if (R.T > RACE.maxT) return this.fail('Гонка затянулась');
    g.ui.goal(`Гонка: ${this.racePlace()}-е место · точка ${Math.min(R.my + 1, R.pts.length)} из ${R.pts.length}`);
  }
  // ---------- слежка ----------
  tailStart(s) {
    const c = this.cur, car = this.jobCar(s.kind, s.paint, s.from, s.to, { k: TAIL.k, name: 'Фургон «Акул»' });
    c.tail = car; c.go = false; if (car) { car.tail = true; car.halt = true; } // грузится: тронется, когда герой подъедет
  }
  tailUpdate(dt, hero) {
    const g = this.g, c = this.cur, car = c.tail, T = g.traffic, s = this.step();
    if (!car || !T.cars.includes(car)) return this.fail('Фургон потерян');
    if (car.hp < (CARS[s.kind] || CARS.van).hp - 1) return this.fail('Вы спугнули водителя');
    const d = Math.hypot(hero.x - car.x, hero.z - car.z);
    if (!c.go) { if (d > TAIL.start) { g.ui.goal(`Фургон грузится в Доках: ${Math.round(d)} м`); return; } c.go = true; car.halt = false; c.t = 0; g.ui.toast('Фургон тронулся — держитесь позади, но не вплотную', 2.6); }
    if (d < TAIL.near) { c.spot += dt; if (c.spot > TAIL.spotT) return this.fail('Водитель заметил хвост'); if (!c.warned) { c.warned = true; g.ui.toast('Слишком близко — отстаньте!', 2, 'bad'); } }
    else { c.spot = Math.max(0, c.spot - dt * 0.5); if (d > TAIL.near + 6) c.warned = false; }
    if (d > TAIL.far) return this.fail('Фургон ушёл');
    if (d > TAIL.far - TAIL.warn && c.t > 2) g.ui.goal('Фургон уходит — не отставайте'); else g.ui.goal(`Слежка: ${Math.round(d)} м`);
    if (T.goalLeft(car) < 8 && car.v < 1.5) { car.halt = true; g.ui.goal(null); g.ui.toast('Фургон приехал на склад «Акул»', 2.4, 'good'); this.advance(); }
  }
  // ---------- разбить машину ----------
  wreckStart(s) {
    const c = this.cur;
    if (s.car === 'tail') { c.target = c.tail; return; }
    const sp = s.spawn; c.target = this.jobCar(sp.kind, sp.paint, sp.from, sp.to, { k: sp.armored ? 0.95 : 1.15, hp: sp.hp, name: sp.armored ? 'Броневик' : 'Машина детектива' });
    if (c.target) c.target.armored = !!sp.armored;
  }
  // машина потока разбита (game.wreck): она стала настоящей и горит
  wrecked(from, car) {
    const c = this.cur, s = this.step(); if (!c || !s || s.type !== 'wreck' || from !== c.target) return;
    // добыча отлетает на 9 м — за круг взрыва (машина горит 3,4 с и рвётся): по бокам, иначе вперёд или назад
    const name = s.drop === 'cash' ? 'Деньги' : 'Папка', sx = Math.cos(car.a), sz = -Math.sin(car.a), fx = Math.sin(car.a), fz = Math.cos(car.a);
    c.drop = null;
    for (const [ux, uz] of [[sx, sz], [-sx, -sz], [fx, fz], [-fx, -fz]]) { const q = this.freeSpot(car.x + ux * 9, car.z + uz * 9); if (q) { c.drop = { x: q.x, z: q.z, name }; break; } }
    if (!c.drop) c.drop = { x: car.x + sx * 9, z: car.z + sz * 9, name };
    this.g.ui.toast(s.drop ? `Машина горит и сейчас рванёт! ${name === 'Деньги' ? 'Деньги вылетели' : 'Папка вылетела'} на дорогу` : 'Фургон разбит!', 2.8, 'good');
    this.advance();
  }
  wreckUpdate(dt, hero) {
    const g = this.g, c = this.cur, s = this.step(), car = c.target, T = g.traffic;
    if (!car) return this.fail('Машина не нашлась');
    if (!T.cars.includes(car)) { if (car.hp > 0) return this.fail('Машина ушла'); return; } // разбитую подхватит wrecked()
    if (s.spawn && T.goalLeft(car) < 8 && car.v < 1.5) return this.fail(s.fail || 'Машина доехала');
    g.ui.goal(`${car.name || 'Машина'}: прочность ${Math.max(0, Math.round(car.hp))}`);
  }
  // ---------- посадить человека в машину ----------
  rescueStart(s) {
    const g = this.g, c = this.cur, grp = (c.groups && c.groups[0]) || null, at = grp ? { x: grp.x, z: grp.z } : { x: g.hero.x + 6, z: g.hero.z };
    const q = this.freeSpot(at.x + 1.5, at.z) || this.freeSpot(at.x - 1.5, at.z + 1) || at;
    const p = g.people.add({ x: q.x, z: q.z, a: 0, y: groundY(q.x, q.z), look: randomLook(rng(1960), { cast: 'guy', legs: 'pants', top: 0x2a3a6a, bottom: 0x2a3a6a, hair: 0xc8c8c8, hat: null, bag: null, glasses: false, beard: true }), seed: 1960 });
    c.vip = p; if (p) { c.people.push(p); p.wave = 1; g.ui.toast(`${CAST[s.who] ? CAST[s.who].name : 'Он'}: «Рико! Я здесь!»`, 2.6, 'good'); }
  }
  rescueUpdate(dt, hero) {
    const g = this.g, c = this.cur, p = c.vip; if (!p) return this.advance();
    const d = Math.hypot(hero.x - p.x, hero.z - p.z);
    if (hero.mode === 'car' && d < 8 && hero.speed < 2.5) { p.vis = false; c.aboard = hero.car; g.ui.toast('Мигель в машине. В клинику!', 2.4, 'good'); return this.advance(); }
    if (hero.foot && d < 4 && !c.warned) { c.warned = true; g.ui.toast('Мигель ранен и идти не может — подъезжайте на машине', 3, 'bad'); }
  }
  // Мигель выходит у клиники: рядом с машиной, на тротуаре
  dropVip() {
    const c = this.cur, p = c.vip, car = c.aboard; c.aboard = null; if (!p || !car) return;
    const sx = Math.cos(car.a), sz = -Math.sin(car.a), q = this.freeSpot(car.x + sx * 2.4, car.z + sz * 2.4) || this.freeSpot(car.x - sx * 2.4, car.z - sz * 2.4) || { x: car.x + sx * 2.4, z: car.z + sz * 2.4 };
    p.x = q.x; p.z = q.z; p.y = groundY(q.x, q.z); p.a = Math.atan2(sx, sz); p.vis = true; p.wave = 0; p.dirty = true;
  }
  // новая игра или «Продолжить» посреди дела: всё, что дело расставило, убрать сразу
  reset() {
    const g = this.g, c = this.cur; if (c) { this.cleanup(c); this.cur = null; }
    for (const o of this.left) { if (o.foe) g.foes.remove(o.foe); if (o.p) g.people.remove(o.p); if (o.car && g.traffic.cars.includes(o.car)) g.traffic.removeCar(o.car); }
    this.left.length = 0; g.ui.timer(null); g.ui.objective(null); this.placeJob();
  }
  // куда вести героя сейчас: { x, z, name } или null
  target() {
    const c = this.cur, g = this.g;
    if (!c) { const j = this.job; return j && this.next ? { x: j.x, z: j.z, name: j.name, job: true } : null; }
    const s = this.step(); if (!s) return null;
    if (s.type === 'goto' || s.type === 'bring') { if (s.type === 'bring' && c.car && g.hero.car !== c.car) return { x: c.car.x, z: c.car.z, name: 'Машина' }; return this.pos(s.at); }
    if (s.type === 'take') return c.item && !c.item.gone ? { x: c.item.x, z: c.item.z, name: c.item.kind === 'case' ? 'Кейс' : 'Добыча' } : null;
    if (s.type === 'steal') return c.car ? { x: c.car.x, z: c.car.z, name: 'Машина' } : null;
    if (s.type === 'rob') return this.pos(s.place);
    if (s.type === 'jump') return this.pos('ramp');
    if (s.type === 'boat') { const b = g.fleet.list.find(o => o.kind === 'speed' && o.home.place === 'marina' && !o.dead && !o.driver) || g.fleet.list.find(o => !o.dead && !o.driver); return b ? { x: b.x, z: b.z, name: 'Катер' } : null; }
    if (s.type === 'gang') { let best = null, bd = 1e9; for (const grp of c.groups || []) for (const a of grp.members) if (a.st !== 'down') { const d = Math.hypot(a.p.x - g.hero.x, a.p.z - g.hero.z); if (d < bd) { bd = d; best = a; } } return best ? { x: best.p.x, z: best.p.z, name: `«${c.gang.name}»` } : null; }
    if (s.type === 'foes' || s.type === 'boss') { const f = (c.boss && c.boss.st !== 'down') ? c.boss : c.foes.find(q => q.st !== 'down'); return f ? { x: f.p.x, z: f.p.z, name: f.boss ? f.name : '«Акулы»' } : null; }
    if (s.type === 'race') return this.raceTarget();
    if (s.type === 'tail') return c.tail ? { x: c.tail.x, z: c.tail.z, name: 'Фургон' } : null;
    if (s.type === 'wreck') return c.target ? { x: c.target.x, z: c.target.z, name: c.target.name || 'Машина' } : null;
    if (s.type === 'rescue') return c.vip ? { x: c.vip.x, z: c.vip.z, name: 'Мигель' } : null;
    return null;
  }
  // события игры: 'incar', 'inboat', 'rob', 'jump', 'pickup', 'cleared', 'wasted', 'busted', 'carlost', 'wrecked'
  event(name, d) {
    const c = this.cur, g = this.g; if (!c) return;
    const s = this.step(); if (!s) return;
    if (name === 'wasted' || name === 'busted') return this.fail(name === 'wasted' ? 'Вы погибли' : 'Вас задержали');
    if (name === 'wrecked') return this.wrecked(d.from, d.car);
    if (name === 'carlost' && c.aboard && d === c.aboard) return this.fail('Машина с Мигелем потеряна');
    if (name === 'carlost' && c.car && d === c.car && (s.type === 'bring' || s.type === 'steal')) return this.fail('Машина потеряна');
    if (s.type === 'car' && name === 'incar') return this.advance();
    if (s.type === 'boat' && name === 'inboat') return this.advance();
    if (s.type === 'steal' && name === 'incar' && d === c.car) { if (s.wanted) { g.police.crime('alarm', d.x, d.z, true); g.police.atLeast(s.wanted); g.sound.play('alarm', 1); g.ui.toast('Сигнализация! Полиция уже едет', 2.4, 'bad'); } return this.advance(); }
    if (s.type === 'take' && name === 'pickup' && d === c.item) { if (s.wanted) { g.police.crime('alarm', d.x, d.z, true); g.police.atLeast(s.wanted); g.ui.toast(s.say || 'Курьер поднял шум — полиция рядом!', 2.4, 'bad'); } return this.advance(); }
    if (s.type === 'rob' && name === 'rob' && d.p.id === s.place) { if (d.sum > 0) return this.advance(); return this.fail('Налёт сорвался'); }
    if (s.type === 'jump' && name === 'jump' && d.id === s.id) { if (d.ok) return this.advance(); g.ui.toast('Не долетели! Разгонитесь сильнее', 2.4, 'bad'); }
    if (s.type === 'evade' && name === 'cleared') return this.advance();
  }
  update(dt, hero) {
    this.sweep(hero);
    const c = this.cur, g = this.g; if (!c) return;
    const s = this.step(); if (!s) return; c.t += dt;
    if (s.limit) { c.left -= dt; g.ui.timer(Math.max(0, c.left)); if (c.left <= 0) return this.fail('Время вышло'); }
    if (s.type === 'goto') { const a = this.pos(s.at), d = Math.hypot(hero.x - a.x, hero.z - a.z); if (s.boat && g.police.stars) g.police.pinT = g.police.time + 0.5; if (d < (s.r || 7) && (!s.car || !hero.foot) && (!s.boat || hero.mode === 'boat') && (!s.foot || hero.foot) && (!c.aboard || hero.car === c.aboard)) { if (c.aboard) this.dropVip(); this.advance(); } else if (c.aboard && d < (s.r || 7) && hero.car !== c.aboard && !c.warned) { c.warned = true; g.ui.toast('Мигель остался в другой машине', 2.6, 'bad'); } else if (s.foot && d < (s.r || 7) && !hero.foot && !c.warned) { c.warned = true; g.ui.toast('Выйдите из машины: Соль ждёт гостя пешком', 2.6); } } // с грузом на борту береговая охрана не теряет катер из виду
    else if (s.type === 'bring') { const a = this.pos(s.at); if (c.car && hero.car === c.car && Math.hypot(hero.x - a.x, hero.z - a.z) < (s.r || 7) && hero.speed < 4) { g.ui.timer(null); this.advance(); } if (c.car && (c.car.dead || c.car.gone)) this.fail('Машина потеряна'); }
    else if (s.type === 'steal') { if (c.car && (c.car.dead || c.car.gone)) this.fail('Машина потеряна'); }
    else if (s.type === 'evade') { if (g.police.stars === 0) this.advance(); }
    else if (s.type === 'gang') {
      if (!c.groups || !c.groups.length) return this.advance();
      for (const grp of c.groups) if (grp.members.some(a => a.st !== 'down' && Math.hypot(a.p.x - hero.x, a.p.z - hero.z) < 30)) { g.gangs.provoke(c.gang, 'close'); break; }
      const n = this.gangLeft(); g.ui.goal(n ? `«${c.gang.name}»: осталось ${n}` : null);
      if (!n) { c.gang.hold = false; g.ui.goal(null); this.advance(); }
    }
    else if (s.type === 'foes') { const n = this.foesLeft(); g.ui.goal(n ? `«Акулы»: осталось ${n}` : null); if (!n) { g.ui.goal(null); this.advance(); } }
    else if (s.type === 'boss') { if (c.boss && c.boss.st === 'down') { g.ui.goal(null); g.ui.toast('Виктор Соль повержен!', 3, 'good'); this.advance(); } else if (c.boss) g.ui.goal(`${c.boss.name}: ${Math.max(0, Math.round(c.boss.hp))}`); else this.advance(); }
    else if (s.type === 'race') this.raceUpdate(dt, hero);
    else if (s.type === 'tail') this.tailUpdate(dt, hero);
    else if (s.type === 'wreck') this.wreckUpdate(dt, hero);
    else if (s.type === 'rescue') this.rescueUpdate(dt, hero);
  }
  // люди и машины прошлого дела: уходят, когда героя рядом нет (на глазах не исчезают)
  sweep(hero) {
    if (!this.left.length) return;
    const g = this.g;
    for (let i = this.left.length - 1; i >= 0; i--) {
      const o = this.left[i], x = o.p ? o.p.x : o.x, z = o.p ? o.p.z : o.z;
      if (Math.hypot(x - hero.x, z - hero.z) < 70 && !(o.p && o.p.vis === false)) continue;
      if (o.foe) g.foes.remove(o.foe); if (o.p) g.people.remove(o.p); if (o.car && g.traffic.cars.includes(o.car)) g.traffic.removeCar(o.car);
      this.left.splice(i, 1);
    }
  }
  // убрать всё, что дело расставило: враги успокаиваются, машины-цели и люди уходят, когда героя рядом не будет
  cleanup(c) {
    const g = this.g;
    for (const f of c.foes) { f.hostile = false; this.left.push({ foe: f, p: f.p }); }
    for (const p of c.people) if (!c.foes.some(f => f.p === p)) this.left.push({ p });
    for (const car of c.cars) { car.halt = false; if (car.job) { car.job = false; g.traffic.clearGoal(car); this.left.push({ car, x: car.x, z: car.z }); } }
    if (c.race) for (const r of c.race.rivals) if (r.car) { r.car.racer = 0; r.car.k = 1; }
    if (c.gang) c.gang.hold = false;
    g.ui.goal(null); g.ui.count(null);
  }
  finish() {
    const c = this.cur, g = this.g, m = c.m, S = g.S;
    this.cleanup(c);
    this.cur = null; S.mission++; g.ui.timer(null); g.ui.objective(null);
    g.pay(m.reward);
    if (m.drift) { g.carfx.bank(); const b = Math.min(DRIFT.max, Math.round((g.carfx.total - (c.drift0 || 0)) / DRIFT.per)); if (b > 0) { g.pay(b); g.ui.toast(`Бонус за занос: +$${b.toLocaleString('ru-RU')}`, 3, 'good'); } } // «Ночной дрифт» (этап 4)
    if (m.gift) for (const [w, n] of Object.entries(m.gift)) { S.guns[w] = 1; S.ammo[w] = (S.ammo[w] || 0) + n; g.hero.cycle(S, 1, w); }
    if (m.hero) { S.hero = true; if (c.car) { c.car.keep = 0; c.car.tag = 'hero'; c.car.alarmed = false; } }
    if (c.car && !m.hero) c.car.keep = g.vehicles.time + 20;
    if (m.gift) g.ui.toast(g.input.touch ? '«Огонь» — стрелять: цель берётся сама. «Дело» рядом с прохожим — ограбить' : 'Мышь — прицел, левая кнопка — огонь. E у прохожего — «кошелёк или жизнь»; «$» на радаре — налёты', 7, 'good');
    g.sound.play('mission');
    const who = CAST[m.outWho || m.who] || CAST.miguel, pass = () => { g.sound.voice(lineIds(m).out, 1, 0.35); g.ui.passed(m.title, m.reward, m.outro, m.final, who.name); };
    if (m.comic) g.ui.comic(COMICS[m.comic], pass); else pass();
    if (g.stats) g.stats.story(S.mission);
    g.save(); this.placeJob();
  }
  fail(why) {
    const c = this.cur, g = this.g; if (!c) return;
    if (c.item && !c.item.gone) g.pickups.remove(c.item);
    if (c.car && !c.car.gone && g.hero.car !== c.car) g.vehicles.remove(c.car); else if (c.car) c.car.keep = 0;
    if (c.vip && c.aboard) { c.vip.vis = true; c.vip.x = g.hero.x + 1.5; c.vip.z = g.hero.z; }
    this.cleanup(c);
    this.cur = null; g.ui.timer(null); g.ui.objective(null);
    g.ui.toast(`Дело сорвано: ${why.toLowerCase()}. Возьмите его заново у жёлтого круга`, 4.5, 'bad'); g.sound.play('deny');
    this.placeJob();
  }
}
// машина соперника стоит у старта: цель сброшена, пока не дан старт
function T_clear(T, car) { T.clearGoal(car); }

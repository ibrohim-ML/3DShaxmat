import { Vector3 } from 'three';
import { TINT } from '../app/config';
import type { PieceSymbol } from '../core/events';
import type { BoneName, Statue } from '../scene/statue';
import type { Blast } from './shatter';
import type { Effects } from './effects';

export interface Duel {
  tl: gsap.core.Timeline;
  attacker: Statue;
  victim: Statue;
  /** Horizontal unit vector from attacker to victim. */
  along: Vector3;
  fx: Effects;
  /** Magic and blade colour of the attacking side. */
  tint: number;
  /** Breaks the victim at time `at`, with slow motion and camera shake. */
  kill(at: number, blast: Omit<Blast, 'direction'>): void;
}

export interface AttackPlan {
  /** Distance from the victim's centre where the attack starts. Infinity means "from your own square". */
  reach: number;
  /** Builds the attack from time `t` and returns when it ends. */
  build(duel: Duel, t: number): number;
}

type Turn = [x: number, y?: number, z?: number];

/** Turns several stone joints at once. */
export function pose(tl: gsap.core.Timeline, s: Statue, joints: Partial<Record<BoneName, Turn>>, at: number, duration: number, ease = 'power2.inOut'): void {
  for (const [name, [x, y = 0, z = 0]] of Object.entries(joints) as [BoneName, Turn][]) {
    if (s.bones[name]) tl.to(s.bones[name].rotation, { x, y, z, duration, ease }, at);
  }
}

const tip = (length: number) => [new Vector3(0, length * 0.35, 0), new Vector3(0, length, 0)] as const;

function flinch({ tl, victim, along }: Duel, at: number, amount: number): void {
  const p = victim.root.position;
  tl.to(p, { x: p.x + along.x * amount, z: p.z + along.z * amount, duration: 0.12, ease: 'power3.out' }, at);
  tl.to(victim.body.rotation, { x: -0.16, duration: 0.1, ease: 'power3.out' }, at);
  tl.to(victim.body.rotation, { x: 0, duration: 0.35, ease: 'power2.inOut' }, at + 0.12);
}

/** Two-handed cleave from above the crown. */
const king: AttackPlan = {
  reach: 1.95,
  build(d, t) {
    const { tl, attacker: a, fx, tint } = d;
    pose(tl, a, { armR: [-2.95], armL: [-2.95], torso: [-0.24], head: [0.18] }, t, 0.75, 'power2.inOut');
    tl.call(() => fx.audio.whoosh(0.7, 0.4), [], t + 0.1);
    const strike = t + 0.95;
    tl.call(() => fx.trail.start(a.bone('weapon'), ...tip(1.3), tint), [], strike - 0.02);
    tl.call(() => fx.audio.whoosh(0.28, 1.2), [], strike - 0.06);
    pose(tl, a, { armR: [-0.42], armL: [-0.42], torso: [0.34], head: [-0.1] }, strike, 0.2, 'power3.in');
    tl.to(a.body.position, { z: 0.28, duration: 0.2, ease: 'power3.in' }, strike);
    d.kill(strike + 0.15, { power: 6.2, height: 1.9 });
    tl.call(() => fx.trail.stop(), [], strike + 0.26);
    return strike + 1.05;
  },
};

/** Lifts the victim with a gesture, then throws it at the floor. */
const queen: AttackPlan = {
  reach: 3.3,
  build(d, t) {
    const { tl, attacker: a, victim: v, fx, tint } = d;
    pose(tl, a, { armL: [-1.35, 0, 0.25], foreL: [-0.35], armR: [-0.55, 0, -0.2], torso: [-0.12, -0.2], head: [-0.12] }, t, 0.5);
    tl.call(() => { fx.audio.charm(); v.glow(tint, 0.9); }, [], t + 0.2);
    for (let i = 0; i < 9; i++) {
      tl.call(() => fx.glow.emit({ at: v.root.position.clone().setY(0.2), count: 9, spread: 0.6, push: new Vector3(0, 2.6, 0), scatter: 0.5, size: 0.34, grow: -0.4, life: 0.9, color: tint, alpha: 0.9, drag: 0.6 }), [], t + 0.2 + i * 0.09);
    }
    tl.to(v.body.position, { y: 1.75, duration: 0.8, ease: 'power2.out' }, t + 0.25);
    tl.to(v.body.rotation, { x: -0.3, z: 0.22, duration: 0.8, ease: 'sine.inOut' }, t + 0.25);
    const strike = t + 1.22;
    pose(tl, a, { armL: [-0.1, 0, 0.1], foreL: [0], torso: [0.24, 0.1], head: [0.08], armR: [-0.1] }, strike - 0.08, 0.2, 'power3.in');
    tl.call(() => fx.audio.whoosh(0.2, 1.1), [], strike - 0.1);
    tl.to(v.body.position, { y: 0, duration: 0.16, ease: 'power3.in' }, strike);
    tl.to(v.body.rotation, { x: 0, z: 0.1, duration: 0.16, ease: 'power3.in' }, strike);
    d.kill(strike + 0.15, { power: 4.6, height: 0.3, lift: 1.05 });
    return strike + 1.1;
  },
};

/** Slams the staff: a wave runs along the floor and cracks the victim from inside. */
const bishop: AttackPlan = {
  reach: 3.3,
  build(d, t) {
    const { tl, attacker: a, victim: v, fx, tint } = d;
    const crook = () => a.bone('weapon').localToWorld(new Vector3(0.22, 1.35, 0));
    pose(tl, a, { armR: [-0.62], armL: [-0.7, 0, 0.5], torso: [-0.14], head: [-0.16] }, t, 0.55);
    tl.to(a.bone('weapon').rotation, { x: 0.5, duration: 0.55, ease: 'power2.inOut' }, t);
    tl.call(() => { fx.audio.charm(); a.glow(tint, 0.35); }, [], t + 0.1);
    for (let i = 0; i < 8; i++) tl.call(() => fx.glow.emit({ at: crook(), count: 7, spread: 0.12, scatter: 0.7, size: 0.4, grow: 0.4, life: 0.5, color: tint, alpha: 1 }), [], t + 0.12 + i * 0.09);
    const strike = t + 0.8;
    pose(tl, a, { armR: [0.04], armL: [0], torso: [0.12], head: [0.05], weapon: [0] }, strike, 0.14, 'power3.in');
    tl.call(() => {
      fx.audio.impact(0.6, false);
      fx.wave.fire(a.root.position, 7, 0.8, tint);
      fx.rig.jolt(0.35);
      v.glow(tint, 0.5);
      fx.glow.emit({ at: a.root.position.clone().setY(0.1), count: 40, spread: 0.7, outward: 4.5, scatter: 0.6, size: 0.3, life: 0.7, color: tint, alpha: 0.9 });
    }, [], strike + 0.13);
    tl.to(v.material.userData.stone.uCrack, { value: 1, duration: 0.5, ease: 'power1.in' }, strike + 0.32);
    tl.to(v.body.rotation, { z: 0.035, duration: 0.04, repeat: 13, yoyo: true }, strike + 0.34);
    tl.call(() => { a.glow(null); fx.glow.emit({ at: v.root.position.clone().setY(1.2), count: 60, spread: 0.3, scatter: 5, size: 0.7, grow: 0.6, life: 0.45, color: tint, alpha: 1 }); }, [], strike + 0.88);
    d.kill(strike + 0.88, { power: 4.4, height: 1.2, lift: 0.95 });
    return strike + 1.85;
  },
};

/** The horse rears and leaps from its own square, landing hooves first. */
const knight: AttackPlan = {
  reach: Infinity,
  build(d, t) {
    const { tl, attacker: a, victim: v, fx, tint } = d;
    const p = a.root.position, to = v.root.position;
    pose(tl, a, { horse: [-0.3], neck: [-0.22], armR: [-0.7], torso: [0.12] }, t, 0.42);
    tl.to(a.body.position, { y: -0.05, duration: 0.3 }, t);
    const jump = t + 0.5, air = 0.72;
    tl.call(() => { fx.audio.whoosh(air, 0.8); fx.kick(a.root.position, 14); }, [], jump);
    tl.to(p, { x: to.x, z: to.z, duration: air, ease: 'power1.in' }, jump);
    tl.to(p, { y: 3.9, duration: air * 0.56, ease: 'power2.out' }, jump);
    tl.to(p, { y: 0, duration: air * 0.44, ease: 'power3.in' }, jump + air * 0.56);
    pose(tl, a, { horse: [-0.12], neck: [0.15], armR: [-1.6] }, jump, air * 0.5);
    tl.call(() => fx.trail.start(a.bone('weapon'), ...tip(1.05), tint), [], jump + air * 0.86);
    pose(tl, a, { horse: [0.3], neck: [0.3], armR: [0.5], torso: [0.25] }, jump + air * 0.55, air * 0.45, 'power2.in');
    const land = jump + air;
    d.kill(land - 0.07, { power: 6.4, height: 0.7, lift: 0.42 });
    tl.call(() => { fx.trail.stop(); fx.kick(a.root.position, 34); fx.audio.impact(1, false); }, [], land);
    pose(tl, a, { horse: [0], neck: [0], armR: [0], torso: [0] }, land + 0.1, 0.6, 'back.out(1.6)');
    return land + 1.0;
  },
};

/** A tower at full speed. */
const rook: AttackPlan = {
  reach: Infinity,
  build(d, t) {
    const { tl, attacker: a, victim: v, along, fx } = d;
    const p = a.root.position, to = v.root.position, distance = Math.hypot(to.x - p.x, to.z - p.z);
    const stop = Math.min(distance, 1.5), charge = 0.42 + distance * 0.035;
    tl.to(p, { x: p.x - along.x * 0.38, z: p.z - along.z * 0.38, duration: 0.5, ease: 'power2.out' }, t);
    tl.to(a.bone('torso').rotation, { x: -0.16, duration: 0.5, ease: 'power2.out' }, t);
    tl.to(a.bone('head').rotation, { y: Math.PI / 3, duration: 0.55, ease: 'power2.inOut' }, t);
    tl.call(() => fx.audio.grind(0.45, 1.2), [], t);
    const go = t + 0.62;
    tl.call(() => fx.audio.grind(charge, 1.5), [], go);
    tl.to(a.bone('torso').rotation, { x: 0.2, duration: 0.2, ease: 'power2.in' }, go);
    tl.to(p, { x: to.x - along.x * stop, z: to.z - along.z * stop, duration: charge, ease: 'power3.in', onUpdate: () => fx.scrape(a.root.position) }, go);
    d.kill(go + charge - 0.02, { power: 8.6, height: 1.5, lift: 0.2 });
    tl.to(a.bone('torso').rotation, { x: -0.09, duration: 0.14, ease: 'power2.out' }, go + charge);
    tl.to(a.bone('torso').rotation, { x: 0, duration: 0.7, ease: 'elastic.out(1, 0.45)' }, go + charge + 0.14);
    return go + charge + 0.95;
  },
};

/** Shield bash to break the guard, then a straight thrust. */
const pawn: AttackPlan = {
  reach: 1.85,
  build(d, t) {
    const { tl, attacker: a, fx, tint } = d;
    pose(tl, a, { torso: [0, 0.5], armL: [0.15], armR: [0.35] }, t, 0.34);
    const bash = t + 0.42;
    pose(tl, a, { torso: [0.12, -0.6], armL: [-0.42] }, bash, 0.13, 'power3.in');
    tl.to(a.body.position, { z: 0.22, duration: 0.13, ease: 'power3.in' }, bash);
    tl.call(() => {
      fx.audio.impact(0.5, false);
      fx.audio.clang(0.5);
      fx.rig.jolt(0.22);
      fx.dust.emit({ at: d.victim.root.position.clone().addScaledVector(d.along, -0.5).setY(1.2), count: 12, scatter: 1.4, size: 0.4, life: 0.6, alpha: 0.3 });
    }, [], bash + 0.12);
    flinch(d, bash + 0.12, 0.12);
    const wind = bash + 0.3;
    pose(tl, a, { torso: [-0.05, -0.75], armR: [0.85], weapon: [1.35] }, wind, 0.32);
    tl.to(a.body.position, { z: -0.12, duration: 0.32 }, wind);
    const thrust = wind + 0.4;
    tl.call(() => { fx.audio.whoosh(0.2, 1); fx.trail.start(a.bone('weapon'), ...tip(0.92), tint); }, [], thrust - 0.02);
    pose(tl, a, { torso: [0.16, 0.5], armR: [-0.62], weapon: [1.75] }, thrust, 0.15, 'power3.in');
    tl.to(a.body.position, { z: 0.42, duration: 0.15, ease: 'power3.in' }, thrust);
    d.kill(thrust + 0.13, { power: 5.6, height: 1.4 });
    tl.call(() => fx.trail.stop(), [], thrust + 0.2);
    return thrust + 1.0;
  },
};

export const ATTACKS: Record<PieceSymbol, AttackPlan> = { k: king, q: queen, b: bishop, n: knight, r: rook, p: pawn };
export const sideTint = (color: 'w' | 'b'): number => (color === 'w' ? TINT.ember : TINT.frost);

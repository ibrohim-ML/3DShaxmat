import { gsap } from 'gsap';
import { MathUtils, Mesh, Vector3 } from 'three';
import { homeYaw, squareToWorld, TINT } from '../app/config';
import type { Color, MoveEvent, PieceSymbol, Square } from '../core/events';
import type { Pieces } from '../scene/pieces';
import type { Statue } from '../scene/statue';
import type { Crowd } from '../scene/crowd';
import { ATTACKS, BRACE, pose, sideTint, type Duel } from './attacks';
import type { Effects } from './effects';

export interface PlayOptions {
  /** Shortened battles without camera work. */
  fast: boolean;
}

/** Turns a MoveEvent into a scene. The board state itself is never decided here. */
export class Choreographer {
  private tl: gsap.core.Timeline | null = null;
  private finish: (() => void) | null = null;
  private pace = 1;
  private slow = { value: 1 };

  /** How many battles each kind of piece has fought, so it never repeats itself twice in a row. */
  private fought: Partial<Record<PieceSymbol, number>> = {};

  constructor(private pieces: Pieces, private fx: Effects, private crowd: Crowd) {}

  get playing(): boolean {
    return this.tl !== null;
  }

  play(e: MoveEvent, { fast }: PlayOptions): Promise<void> {
    this.skip();
    const mover = this.pieces.at(e.from);
    if (!mover) return Promise.resolve();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.pace = fast || reduced ? 2.1 : 1;
    this.crowd.watch(mover.root.position);
    return this.run((tl) => {
      let t = 0;
      const victim = e.captured && this.pieces.at(e.captured.square);
      if (victim) t = this.duel(tl, mover, victim, e.to, !fast && !reduced);
      else if (e.castleRook) t = this.castle(tl, mover, e);
      else t = mover.type === 'n' ? this.hop(tl, mover, e.to, 0) : this.slide(tl, mover, e.to, 0);
      if (e.promotion) this.promote(tl, mover, e, t);
    });
  }

  /** Opening scene: the armies wake up in a wave that starts at the player's own king. */
  awaken(side: Color): Promise<void> {
    this.pace = 1;
    const { fx } = this, all = this.pieces.standing, heart = this.pieces.king(side)?.root.position ?? new Vector3();
    this.crowd.release(all);
    return this.run((tl) => {
      fx.rig.arrive(side, 3.3);
      tl.call(() => { fx.flare(1); fx.audio.drum(1); }, [], 0.05);
      for (const s of all) {
        const at = 0.45 + s.root.position.distanceTo(heart) / 13;
        const u = s.material.userData.stone;
        if (s.bones.head) s.bones.head.rotation.x = s.type === 'r' ? 0 : 0.5;
        if (s.type !== 'r') s.bone('torso').rotation.x = 0.1;
        this.shiver(tl, s, at, 5);
        tl.call(() => s.glow(sideTint(s.color), 0), [], at);
        tl.to(u.uGlowPower, { value: 0.8, duration: 0.16, yoyo: true, repeat: 1, ease: 'sine.inOut' }, at + 0.01);
        pose(tl, s, s.type === 'r' ? { head: [0] } : { head: [0], torso: [0] }, at + 0.1, 0.55);
        if (s.type === 'n') {
          pose(tl, s, { horse: [-0.28], neck: [-0.2] }, at + 0.1, 0.4);
          pose(tl, s, { horse: [0], neck: [0] }, at + 0.55, 0.3, 'power2.in');
        }
      }
      this.drums(tl, 0.5, 2.0, 0.3, 0.5);
      const slam = 2.35;
      for (const color of ['w', 'b'] as Color[]) {
        const king = this.pieces.king(color);
        if (!king) continue;
        pose(tl, king, { armR: [-0.75], armL: [-0.75], torso: [-0.08] }, slam - 0.55, 0.45);
        pose(tl, king, { armR: [0], armL: [0], torso: [0] }, slam - 0.1, 0.12, 'power3.in');
        tl.call(() => { fx.wave.fire(king.root.position, 11, 1.1, sideTint(color)); fx.kick(king.root.position, 20); }, [], slam);
      }
      tl.call(() => { fx.audio.impact(1, false); fx.audio.gong(); fx.audio.drum(1.2); fx.rig.jolt(0.5); fx.flare(1.4); }, [], slam);
      tl.to({}, { duration: 0.1 }, 3.3);
    });
  }

  /** The beaten king lets go of his sword and bows, then the winners raise their weapons. `sad` changes the music. */
  surrender(king: Statue, sad: boolean): Promise<void> {
    this.pace = 1;
    return this.run((tl) => {
      const front = new Vector3(Math.sin(king.root.rotation.y), 0, Math.cos(king.root.rotation.y));
      const at = king.root.position.clone();
      const others = this.pieces.standing.filter((s) => s !== king);
      const winners = others.filter((s) => s.color !== king.color);
      this.crowd.release([king]);
      this.crowd.watch(at);
      this.fx.shatter.setPosts(others);
      this.fade(tl, this.fx.rig.duel(at.clone().addScaledVector(front, 3), at, others, { gap: 1, tall: king.height, duration: 1.3 }), 0.3);
      this.shiver(tl, king, 0.7);
      tl.call(() => {
        this.fx.audio.gong();
        this.fx.shatter.drop(king.bone('weapon') as Mesh, king.material, front.clone().multiplyScalar(1.5).setY(0.6));
      }, [], 1.35);
      pose(tl, king, { armR: [0.25, 0, -0.35], armL: [0.25, 0, 0.35], foreR: [0.5], foreL: [0.5] }, 1.3, 0.6);
      tl.call(() => this.fx.audio.clang(1), [], 1.95);
      pose(tl, king, { torso: [0.42], head: [0.5] }, 1.9, 1.3);
      this.drums(tl, 0.2, 1.2, 0.5, 0.45);
      // The winners raise their weapons.
      tl.call(() => { this.fx.rig.salute(winners, winners[0].color, 1.7); this.fx.audio.fanfare(sad); this.fx.flare(1.6); }, [], 3.4);
      for (const s of winners) {
        if (s.type === 'r') continue;
        const at = 4.1 + s.root.position.distanceTo(king.root.position) * 0.05;
        const weapon = s.bones.weapon, lift = s.type === 'b' ? 1.1 : 2.7;
        pose(tl, s, s.type === 'k' ? { armR: [-2.9], armL: [-2.9] } : { armR: [-lift], torso: [-0.06], head: [-0.15] }, at, 0.5, 'back.out(1.4)');
        if (weapon && s.type !== 'k') tl.to(weapon.rotation, { x: weapon.rotation.x + lift * 0.94, duration: 0.5, ease: 'power2.inOut' }, at);
        if (s.type === 'n') pose(tl, s, { horse: [-0.34], neck: [-0.2] }, at, 0.5, 'back.out(1.4)');
        tl.call(() => s.glow(TINT.gold, 0.22), [], at + 0.1);
      }
      this.drums(tl, 4.0, 5.8, 0.24, 0.9);
      tl.to({}, { duration: 0.1 }, 6.6);
    });
  }

  /** Ends the current scene at once. The caller puts the board right with `Pieces.sync`. */
  skip(): void {
    if (!this.tl) return;
    this.tl.kill();
    this.fx.trail.clear();
    this.fx.shatter.clear();
    this.end();
  }

  private run(build: (tl: gsap.core.Timeline) => void): Promise<void> {
    return new Promise((resolve) => {
      const tl = gsap.timeline({ paused: true, onComplete: () => this.end() });
      this.tl = tl;
      this.finish = resolve;
      build(tl);
      tl.timeScale(this.pace).play();
    });
  }

  private end(): void {
    gsap.killTweensOf(this.slow);
    this.slow.value = 1;
    this.fx.stage.speed = 1;
    this.tl = null;
    this.crowd.watch(null);
    const done = this.finish;
    this.finish = null;
    done?.();
  }

  private bulletTime(): void {
    if (this.pace > 1) return;
    const apply = () => {
      this.tl?.timeScale(this.pace * this.slow.value);
      this.fx.stage.speed = this.slow.value;
    };
    this.slow.value = 0.16;
    apply();
    gsap.killTweensOf(this.slow);
    gsap.to(this.slow, { value: 1, duration: 0.55, delay: 0.26, ease: 'power2.in', onUpdate: apply });
  }

  private turn(tl: gsap.core.Timeline, s: Statue, yaw: number, at: number, duration: number): void {
    // Every part of the scene that turns a statue starts from its home heading or from a duel heading.
    const from = (s.root.userData.yaw as number | undefined) ?? s.root.rotation.y;
    const to = from + MathUtils.euclideanModulo(yaw - from + Math.PI, Math.PI * 2) - Math.PI;
    s.root.userData.yaw = to;
    tl.to(s.root.rotation, { y: to, duration, ease: 'power2.inOut' }, at);
    if (Math.abs(to - from) > 0.2) tl.call(() => this.fx.audio.grind(duration * 0.8, 0.7), [], at);
  }

  private fade(tl: gsap.core.Timeline, statues: Statue[], at: number, value = 0): void {
    for (const s of statues) tl.to(s.material.userData.stone.uFade, { value, duration: 0.45 }, at);
  }

  /** Stone waking up: a tremble and falling dust. */
  private shiver(tl: gsap.core.Timeline, s: Statue, at: number, dust = 16): void {
    tl.to(s.body.rotation, { z: 0.018, duration: 0.045, repeat: 9, yoyo: true, ease: 'none' }, at);
    tl.to(s.body.rotation, { z: 0, duration: 0.05 }, at + 0.46);
    tl.call(() => {
      const p = s.root.position.clone();
      this.fx.dust.emit({ at: p.clone().setY(s.height * 0.75), count: dust, spread: 0.4, scatter: 0.25, size: 0.3, life: 1.1, alpha: 0.28, gravity: 2.6, drag: 0.7 });
      this.fx.kick(p, dust >> 1);
    }, [], at);
  }

  /** War drums, getting louder until `to`. */
  private drums(tl: gsap.core.Timeline, from: number, to: number, gap: number, power: number): void {
    for (let at = from, i = 0; at < to; at += gap, i++) {
      const swell = 0.45 + 0.55 * ((at - from) / (to - from));
      tl.call(() => this.fx.audio.drum(power * swell * (i % 2 ? 0.65 : 1)), [], at);
    }
  }

  private slide(tl: gsap.core.Timeline, s: Statue, to: Square, at: number): number {
    const p = s.root.position, goal = squareToWorld(to), distance = Math.hypot(goal.x - p.x, goal.z - p.z);
    const duration = 0.5 + distance * 0.085;
    // Lean into the direction of travel, seen from the statue itself.
    const yaw = homeYaw(s.color), dx = (goal.x - p.x) / distance, dz = (goal.z - p.z) / distance;
    const forward = dx * Math.sin(yaw) + dz * Math.cos(yaw), side = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    tl.call(() => this.fx.audio.grind(duration * 0.86), [], at);
    tl.to(s.body.rotation, { x: -0.045 * forward, z: 0.045 * side, duration: 0.18, ease: 'power2.out' }, at);
    tl.to(p, { ...goal, duration, ease: 'power2.inOut', onUpdate: () => this.fx.scrape(p) }, at + 0.06);
    tl.to(s.body.rotation, { x: 0.04 * forward, z: -0.04 * side, duration: duration * 0.45, ease: 'sine.inOut' }, at + 0.06 + duration * 0.45);
    tl.to(s.body.rotation, { x: 0, z: 0, duration: 0.4, ease: 'elastic.out(1, 0.5)' }, at + 0.06 + duration);
    tl.call(() => this.fx.kick(p, 9), [], at + duration);
    return at + duration + 0.3;
  }

  private hop(tl: gsap.core.Timeline, s: Statue, to: Square, at: number): number {
    const p = s.root.position, goal = squareToWorld(to), air = 0.62;
    pose(tl, s, { horse: [-0.24], neck: [-0.18] }, at, 0.26);
    const jump = at + 0.28;
    tl.call(() => { this.fx.kick(p, 10); this.fx.audio.whoosh(air, 0.5); }, [], jump);
    tl.to(p, { ...goal, duration: air, ease: 'sine.inOut' }, jump);
    tl.to(p, { y: 4.1, duration: air * 0.5, ease: 'power2.out' }, jump);
    tl.to(p, { y: 0, duration: air * 0.5, ease: 'power2.in' }, jump + air * 0.5);
    pose(tl, s, { horse: [0.16], neck: [0.12] }, jump + air * 0.4, air * 0.55);
    tl.call(() => { this.fx.kick(p, 22); this.fx.audio.impact(0.55, false); this.fx.rig.jolt(0.2); }, [], jump + air);
    pose(tl, s, { horse: [0], neck: [0] }, jump + air, 0.4, 'back.out(1.8)');
    return jump + air + 0.4;
  }

  private castle(tl: gsap.core.Timeline, king: Statue, e: MoveEvent): number {
    const rook = this.pieces.at(e.castleRook!.from);
    const end = this.slide(tl, king, e.to, 0);
    if (!rook) return end;
    const p = rook.root.position, goal = squareToWorld(e.castleRook!.to);
    tl.call(() => { this.fx.audio.charm(); rook.glow(sideTint(rook.color), 0.7); }, [], 0.15);
    tl.to(p, { y: 4.3, duration: 0.55, ease: 'power2.inOut' }, 0.15);
    tl.to(p, { ...goal, duration: 0.7, ease: 'power2.inOut' }, 0.55);
    tl.to(p, { y: 0, duration: 0.34, ease: 'power3.in' }, 1.2);
    tl.call(() => { rook.glow(null); this.fx.kick(p, 30); this.fx.audio.impact(0.85, false); this.fx.rig.jolt(0.4); }, [], 1.54);
    return 1.95;
  }

  private duel(tl: gsap.core.Timeline, a: Statue, v: Statue, to: Square, film: boolean): number {
    const { fx } = this;
    const round = this.fought[a.type] ?? Math.floor(Math.random() * 2), plans = ATTACKS[a.type];
    this.fought[a.type] = round + 1;
    const plan = plans[round % plans.length], from = a.root.position.clone(), target = v.root.position.clone();
    const along = target.clone().sub(from).setY(0), distance = along.length();
    along.normalize();
    this.crowd.release([a, v]);
    this.crowd.watch(target);
    a.root.userData.yaw = a.root.rotation.y;
    v.root.userData.yaw = v.root.rotation.y;
    const others = this.pieces.standing.filter((s) => s !== a && s !== v);
    fx.shatter.setPosts(others);
    const gap = plan.reach === Infinity ? 1.6 : Math.min(plan.reach, distance);
    const faded = film ? fx.rig.duel(from, target, others, { gap, tall: Math.max(a.height, v.height) }) : [];
    const inView = others.filter((s) => !faded.includes(s));
    this.fade(tl, faded, 0.2);

    const heading = Math.atan2(along.x, along.z);
    this.turn(tl, a, heading, 0.1, 0.5);
    this.shiver(tl, a, 0.1);
    this.turn(tl, v, heading + Math.PI, 0.35, 0.45);
    let t = 0.68;
    const walk = plan.reach === Infinity ? 0 : distance - plan.reach;
    if (walk > 0.05) {
      const duration = 0.4 + walk * 0.1, p = a.root.position;
      tl.call(() => fx.audio.grind(duration, 1.1), [], t);
      tl.to(p, { x: from.x + along.x * walk, z: from.z + along.z * walk, duration, ease: 'power2.inOut', onUpdate: () => fx.scrape(p) }, t);
      t += duration;
    }
    this.drums(tl, 0.1, t, 0.36, 0.7);
    pose(tl, v, BRACE[v.type], t - 0.05, 0.4);
    if (film) {
      tl.call(() => fx.rig.closeUp(a, along, inView), [], t + 0.02);
      tl.call(() => fx.rig.cutBack(), [], t + 0.52);
    }
    const start = t, tint = sideTint(a.color), across = new Vector3(along.z, 0, -along.x);
    const duel: Duel = {
      tl, attacker: a, victim: v, along, fx, tint,
      kill: (at, { side = 0, ...blast }) => {
        const direction = along.clone().multiplyScalar(side ? 0.45 : 1).addScaledVector(across, side).normalize();
        // The fragments are cut from the resting pose, so the victim lowers its guard just before the blow.
        pose(tl, v, Object.fromEntries(Object.keys(BRACE[v.type]).map((bone) => [bone, [0]])), at - 0.13, 0.12, 'power2.in');
        this.drums(tl, Math.max(start + 0.15, at - 0.75), at - 0.1, 0.13, 0.5);
        if (film) tl.call(() => fx.rig.pushIn(0.1, 0.5, round % 2 ? 0.3 : -0.3, inView), [], at - 0.2);
        tl.call(() => {
          this.bulletTime();
          fx.shatter.burst(v, { direction, ...blast });
          fx.audio.drum(0.6);
          fx.flare(0.8);
          fx.audio.impact(1.15);
          fx.rig.jolt(film ? 0.8 : 0.4);
          const mid = v.root.position.clone().setY(blast.height);
          fx.dust.emit({ at: mid, count: 34, spread: 0.45, push: direction.clone().multiplyScalar(blast.power * 0.4), scatter: 2.4, size: 0.8, grow: 2.2, life: 1.8, alpha: 0.13, color: v.color === 'w' ? 0x9c907c : 0x4b4843 });
          fx.kick(v.root.position, 16);
          gsap.to(v.material.userData.stone.uGlowPower, { value: 0, duration: 0.9 });
          gsap.to(v.material.userData.stone.uCrack, { value: 0, duration: 1.1 });
          fx.glow.emit({ at: mid.addScaledVector(along, -0.35), count: 26, spread: 0.1, push: direction.clone().multiplyScalar(2), scatter: 4.2, size: 0.16, grow: -0.5, life: 0.6, color: tint, alpha: 1, gravity: 9, drag: 0.5 });
        }, [], at);
      },
    };
    t = plan.build(duel, t);
    if (film) tl.call(() => fx.rig.release(0.95), [], t - 0.25);
    this.fade(tl, faded, t - 0.1, 1);

    // Settle on the target square.
    const goal = squareToWorld(to), p = a.root.position;
    pose(tl, a, { torso: [0], head: [0], armR: [0], armL: [0], foreR: [0], foreL: [0] }, t - 0.3, 0.55);
    const weapon = a.bones.weapon;
    if (weapon) tl.to(weapon.rotation, { x: weapon.rotation.x, y: weapon.rotation.y, z: weapon.rotation.z, duration: 0.5 }, t - 0.3);
    tl.to(a.body.position, { x: 0, y: 0, z: 0, duration: 0.4 }, t - 0.3);
    pose(tl, a, { horse: [0], neck: [0] }, t - 0.3, 0.4);
    tl.call(() => { if (Math.hypot(goal.x - p.x, goal.z - p.z) > 0.1) fx.audio.grind(0.45, 0.9); }, [], t);
    tl.to(p, { ...goal, y: 0, duration: 0.55, ease: 'power2.inOut', onUpdate: () => fx.scrape(p) }, t);
    this.turn(tl, a, homeYaw(a.color), t + 0.1, 0.5);
    tl.call(() => { a.root.userData.yaw = v.root.userData.yaw = undefined; }, [], t + 0.62);
    return t + 0.65;
  }

  private promote(tl: gsap.core.Timeline, pawn: Statue, e: MoveEvent, at: number): number {
    this.crowd.release([pawn]);
    const { fx } = this, next = this.pieces.spare(e.promotion!, e.color), goal = squareToWorld(e.to);
    const ground = new Vector3(goal.x, 0.1, goal.z);
    if (this.pace === 1) tl.call(() => {
      const others = this.pieces.standing.filter((s) => s !== pawn && s.root.visible);
      fx.rig.duel(ground.clone().add(new Vector3(0, 0, -Math.cos(homeYaw(e.color)))), ground, others.filter((s) => s.square !== e.captured?.square), { gap: 1, tall: next.height, duration: 0.7 });
    }, [], Math.max(0, at - 0.4));
    tl.call(() => { fx.audio.charm(); pawn.glow(TINT.gold, 1.2); fx.wave.fire(ground, 4, 1.1, TINT.gold); }, [], at);
    tl.to(pawn.material.userData.stone.uCrack, { value: 1, duration: 0.6 }, at);
    for (let i = 0; i < 18; i++) {
      tl.call(() => fx.glow.emit({ at: ground, count: 9, spread: 0.7, push: new Vector3(0, 3.4, 0), scatter: 0.5, size: 0.3, grow: -0.4, life: 1.0, color: TINT.gold, alpha: 0.9, drag: 0.5 }), [], at + 0.1 + i * 0.1);
    }
    tl.call(() => {
      fx.shatter.burst(pawn, { direction: new Vector3(), power: 2.8, height: 1, lift: 1.1 });
      fx.audio.impact(0.7);
      next.root.position.set(goal.x, -next.height - 0.1, goal.z);
      next.root.visible = true;
      next.glow(TINT.gold, 1);
    }, [], at + 0.65);
    tl.call(() => fx.audio.grind(1, 1.3), [], at + 0.7);
    tl.to(next.root.position, { y: 0, duration: 1.15, ease: 'power3.out' }, at + 0.7);
    tl.call(() => { next.glow(null); fx.kick(ground, 20); }, [], at + 1.85);
    tl.call(() => fx.rig.release(0.9), [], at + 2.1);
    tl.to({}, { duration: 0.5 }, at + 1.85);
    return at + 2.35;
  }
}

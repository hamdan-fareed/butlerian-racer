import { Group, Vector3, type Quaternion, type WebGLRenderer } from 'three';
import { CRASH, FLIGHT, type RivalLook } from '../config';
import { quad } from '../gfx/common';
import type { Racer } from '../game/racer';
import { newFrame, type Track } from '../game/track';
import { Burst, Trail } from './effects';
import { ShipSprite } from './ship';
import { HULLS } from './shipModel';

const deg = Math.PI / 180;
const glide = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));

/** What it takes to draw a ship in flight: any racer, or the ghost of a best run. */
export type Flyer = Pick<Racer, 'view' | 'crash' | 'safe' | 'hits' | 'pace' | 'burning'>;
export interface Eye { pos: Vector3; dir: Vector3; facing: Quaternion; roll: number }

/** Everything drawn for one ship in flight: sprite, shadow, exhaust, crash. */
export class ShipView {
  readonly group = new Group();
  readonly at = new Vector3();
  private sprite: ShipSprite;
  private shadow = quad(`void main(){ vec2 g=floor(vPx/3.)*3.; float r=length(g/uSize*2.); gl_FragColor=vec4(0.,0.,0.,step(r,.95)*(mod(floor(vPx.x/3.)+floor(vPx.y/3.),2.)<.5?.75:.45)); }`, {}, 15);
  private trail: Trail; private burst: Burst;
  private roll = 0; private yaw = 0; private pitch = 0; private rush = 0;
  private f = newFrame(); private v = new Vector3();

  /** Become another ship. */
  dress(look: RivalLook) {
    this.sprite.dress(look);
    this.trail.color = look.trail;
    this.burst.color = look.hull[3];
  }
  constructor(look: RivalLook, own = false) {
    this.sprite = new ShipSprite(30, { w: 92, h: 75, tilt: 6.6, model: HULLS[look.shape](), hull: look.hull, outline: look.outline });
    this.trail = new Trail(own ? undefined : look.hull[3]);
    this.burst = new Burst(look.hull[3]);
    for (const q of [this.sprite.quad, this.shadow]) q.material.depthTest = true;
    this.sprite.quad.material.depthWrite = true;
    this.group.add(this.shadow, this.trail.mesh, this.sprite.quad, this.burst.mesh);
  }
  /** Only the see-through sprite: no exhaust, no shadow. */
  haunt() { this.sprite.ghost = true; this.group.remove(this.shadow, this.trail.mesh, this.burst.mesh); }
  reset() { this.roll = this.yaw = this.pitch = this.rush = 0; }

  /** px: device pixels per sprite pixel. unit: world size of a device pixel, or null to work it out from the depth. */
  update(r: WebGLRenderer, track: Track, ship: Flyer, origin: Vector3, eye: Eye, px: number, unit: number | null, focal: number, t: number, dt: number, calm: boolean) {
    const n = ship.view, f = track.at(n.s, this.f, origin), broken = ship.crash >= 0;
    const over = (n.speed / ship.pace - FLIGHT.baseSpeed) / (FLIGHT.nitroSpeed - FLIGHT.baseSpeed);
    this.rush = glide(this.rush, Math.min(1, Math.max(0, over)), over > this.rush ? 7 : 3, dt);
    const lean = n.vx / ship.pace / FLIGHT.steerSpeed;
    this.roll = glide(this.roll, -lean * FLIGHT.roll * deg, 14, dt);
    this.yaw = glide(this.yaw, -lean * 0.24, 14, dt);
    this.pitch = glide(this.pitch, n.y > 0 ? n.vy * 0.022 : -this.rush * 0.05, 10, dt);
    this.sprite.pose(r, this.pitch, this.yaw, this.roll + (f.bank - eye.roll) * 0.8);
    this.at.copy(f.pos).addScaledVector(f.right, n.x).addScaledVector(f.up, n.y + 1.05 + (calm ? 0 : Math.sin(t * 3.1 + n.x) * 0.05));
    const depth = this.v.copy(this.at).sub(eye.pos).dot(eye.dir);
    this.sprite.stand(this.at, eye.facing, px, unit ?? depth / focal);
    // After a crash the ship blinks in tiles until it can be hit again.
    this.sprite.quad.visible = !broken && !(ship.safe > 0 && Math.floor(ship.safe * 12) % 3 === 0);
    this.burst.update(this.at, broken ? Math.min(ship.crash / CRASH.seconds, ship.hits > 0 ? 1 : 0.42) : -1);
    this.trail.mesh.visible = !broken;
    this.trail.update(track, n.s, n.x, n.y, origin, ship.burning ? Math.max(0.35, this.rush) : this.rush * 0.8, 1.1);
    this.shadow.visible = !broken;
    this.shadow.position.copy(f.pos).addScaledVector(f.right, n.x).addScaledVector(f.up, 0.06);
    this.shadow.up.copy(f.fwd);
    this.shadow.lookAt(this.v.copy(this.shadow.position).add(f.up));
    const k = 1 - Math.min(0.5, n.y * 0.16);
    this.shadow.material.uniforms.uSize.value.set(78, 48);
    this.shadow.scale.set(2.7 * k, 1.7 * k, 1);
  }
}

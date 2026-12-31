/** The only thing game code may read. Touch controls can fill in the same fields later. */
export interface Controls {
  /** -1 left to 1 right. */
  moveX: number;
  nitro: boolean;
  /** True once per press. */
  takeHop(): boolean;
}

const LEFT = ['KeyA', 'ArrowLeft'], RIGHT = ['KeyD', 'ArrowRight'];
const NITRO = ['ShiftLeft', 'ShiftRight', 'KeyW', 'ArrowUp'];
const GAME_KEYS = new Set([...LEFT, ...RIGHT, ...NITRO, 'ArrowDown', 'Space']);

export class Keyboard implements Controls {
  private down = new Set<string>();
  private hop = false;
  /** Only swallow keys while flying, so menus stay normal. */
  active = false;
  onKey: (code: string) => void = () => {};

  constructor() {
    addEventListener('keydown', (e) => {
      // Leave browser shortcuts alone; macOS also drops key-ups while Cmd is held.
      if (e.metaKey || e.ctrlKey) return this.clear();
      if (this.active && GAME_KEYS.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      if (e.code === 'Space') this.hop = true;
      this.onKey(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.clear());
  }
  clear() { this.down.clear(); this.hop = false; }
  private any(codes: string[]) { return codes.some((c) => this.down.has(c)); }
  get moveX() { return (this.any(RIGHT) ? 1 : 0) - (this.any(LEFT) ? 1 : 0); }
  get nitro() { return this.any(NITRO); }
  takeHop() { const h = this.hop; this.hop = false; return h; }
}

import { save } from '../save';

interface Track { file: string; title?: string }

/** Optional nasheeds, listed in audio/nasheeds/list.json as [{ "file": "name.mp3" }]. With an empty list nothing of this shows. */
export class Nasheeds {
  tracks: Track[] = [];
  private audio: HTMLAudioElement | null = null;
  private at = 0; private duck = 0; private level = 0;

  constructor() {
    fetch('./audio/nasheeds/list.json').then((r) => (r.ok ? r.json() : [])).then((l) => {
      if (Array.isArray(l)) this.tracks = l.filter((t) => typeof t?.file === 'string');
    }).catch(() => { /* none */ });
  }
  /** Step back while something loud plays. */
  quiet(seconds: number) { this.duck = Math.max(this.duck, seconds); }
  /** allowed: the player has pressed something and the window is in front. */
  update(dt: number, allowed: boolean) {
    this.duck = Math.max(0, this.duck - dt);
    const on = allowed && save.nasheeds && !save.mute && this.tracks.length > 0;
    if (!on) { if (this.audio && !this.audio.paused) this.audio.pause(); return; }
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.addEventListener('ended', () => this.load(this.at + 1));
      this.load(0);
    }
    if (this.audio.paused && this.audio.readyState > 1) this.audio.play().catch(() => {});
    const want = (save.nasheedVolume / 100) ** 2 * (this.duck > 0 ? 0.35 : 1);
    this.level += (want - this.level) * Math.min(1, dt * 6);
    this.audio.volume = Math.min(1, this.level);
  }
  private load(i: number) {
    this.at = i % this.tracks.length;
    this.audio!.src = `./audio/nasheeds/${encodeURIComponent(this.tracks[this.at].file)}`;
    this.audio!.play().catch(() => {});
  }
}

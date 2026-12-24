const effects = ["gravity", "pulse", "ignite", "launch", "boom", "break"] as const;
export type Effect = typeof effects[number];

export class SpatialAudio {
  private clips = new Map<Effect, AudioBuffer>();
  private voices = 0;

  private async preload(ctx: AudioContext, name: Effect) {
    const response = await fetch("/sounds/" + name + ".mp3");
    if (!response.ok) throw new Error("Failed to load " + name);
    this.clips.set(name, await ctx.decodeAudioData(await response.arrayBuffer()));
  }

  effect(name: Effect, point: { x: number; y: number; z: number }) {
    const clip = this.clips.get(name);
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted || !clip || this.voices >= 12) return;
    const source = ctx.createBufferSource();
    source.buffer = clip;
    const panner = ctx.createPanner();
    panner.refDistance = 5;
    panner.rolloffFactor = 0.65;
    panner.positionX.value = point.x;
    panner.positionY.value = point.y;
    panner.positionZ.value = point.z;
    source.connect(panner);
    panner.connect(this.master);
    this.voices++;
    source.onended = () => {
      this.voices--;
      source.disconnect();
      panner.disconnect();
    };
    source.start();
  }

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;
  private wind?: OscillatorNode;
  private waterNodes: AudioNode[] = [];

  async unlock(): Promise<void> {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.18;
      this.master.connect(this.ctx.destination);
      this.startWind();
      for (const name of effects) void this.preload(this.ctx, name).catch(console.warn);
    }
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.18;
  }

  setListener(x: number, y: number, z: number, fx: number, fy: number, fz: number): void {
    if (!this.ctx) return;
    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.value = x;
      listener.positionY.value = y;
      listener.positionZ.value = z;
      listener.forwardX.value = fx;
      listener.forwardY.value = fy;
      listener.forwardZ.value = fz;
    } else {
      listener.setPosition(x, y, z);
      listener.setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  ping(x: number, y: number, z: number, freq = 440): void {
    if (!this.ctx || !this.master || this.muted) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const panner = this.ctx.createPanner();
    panner.panningModel = "HRTF";
    panner.positionX.value = x;
    panner.positionY.value = y;
    panner.positionZ.value = z;
    osc.frequency.value = freq;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(panner);
    panner.connect(this.master);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.25);
    osc.stop(this.ctx.currentTime + 0.26);
  }

  setWater(points: Array<{ x: number; y: number; z: number }>): void {
    if (!this.ctx || !this.master) return;
    for (const node of this.waterNodes) node.disconnect();
    this.waterNodes = [];
    const sample = points[Math.floor(points.length / 2)];
    if (!sample) return;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.25;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 900;
    const panner = this.ctx.createPanner();
    panner.positionX.value = sample.x;
    panner.positionY.value = sample.y;
    panner.positionZ.value = sample.z;
    src.connect(filter);
    filter.connect(panner);
    panner.connect(this.master);
    src.start();
    this.waterNodes.push(src, filter, panner);
  }

  private startWind(): void {
    if (!this.ctx || !this.master) return;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.08;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    src.connect(filter);
    filter.connect(this.master);
    src.start();
  }
}

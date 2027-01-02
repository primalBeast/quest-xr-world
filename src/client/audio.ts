const effects = ["gravity", "pulse", "ignite", "launch", "boom", "break"] as const;
export type Effect = typeof effects[number];

export class SpatialAudio {
  private clips = new Map<Effect | "crackle", AudioBuffer>();
  private fires = new Map<number,{source:AudioBufferSourceNode; panner:PannerNode; gain:GainNode; level:number}>();
  private voices = 0;

  private fallback(ctx: AudioContext, name: Effect | "crackle"): AudioBuffer {
    const seconds = name === "crackle" ? 1.2 : name === "boom" ? 0.8 : 0.28;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    const freq = name === "pulse" ? 180 : name === "gravity" ? 90 : name === "ignite" ? 420 : name === "launch" ? 140 : name === "break" ? 260 : name === "boom" ? 55 : 70;
    for (let i = 0; i < data.length; i++) {
      const t = i / ctx.sampleRate;
      const env = Math.exp(-t * (name === "crackle" ? 0.4 : 8));
      data[i] = env * (Math.sin(2 * Math.PI * freq * t) * 0.35 + (Math.random() * 2 - 1) * 0.08);
    }
    return buffer;
  }

  private async preload(ctx: AudioContext, name: Effect | "crackle") {
    let last: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetch("/sounds/" + name + ".mp3", { cache: "reload" });
        const type = response.headers.get("content-type") ?? "";
        if (!response.ok || (type && !type.includes("audio") && !type.includes("mpeg") && !type.includes("octet-stream"))) {
          throw new Error("Failed to load " + name);
        }
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength < 64) throw new Error("Failed to load " + name);
        this.clips.set(name, await ctx.decodeAudioData(bytes.slice(0)));
        return;
      } catch (error) {
        last = error;
        await new Promise((resolve) => setTimeout(resolve, 180 * (attempt + 1)));
      }
    }
    this.clips.set(name, this.fallback(ctx, name));
    console.warn("Failed to load " + name, last);
  }

  fire(slot:number, point:{x:number;y:number;z:number}|null, distance:number, handheld=false) {
    const clip=this.clips.get("crackle");
    const ctx=this.ctx;
    if (!clip || !ctx || !this.master) return;
    let loop=this.fires.get(slot);
    if (!point || distance>=22 || this.muted) {
      if (loop) {
        loop.gain.gain.setTargetAtTime(0,ctx.currentTime,.025);
        loop.source.stop(ctx.currentTime+.13);
        this.fires.delete(slot);
      }
      return;
    }
    if (!loop) {
      const source=ctx.createBufferSource(), panner=ctx.createPanner(), gain=ctx.createGain();
      source.buffer=clip;
      source.loop=true;
      source.playbackRate.value=handheld ? 1.14 : .965+slot*.023;
      panner.refDistance=2.5;
      gain.gain.value=0;
      source.connect(panner).connect(gain).connect(this.master);
      source.onended=()=>{source.disconnect();panner.disconnect();gain.disconnect();};
      source.start(0,(slot*2.17)%clip.duration);
      loop={source,panner,gain,level:0};
      this.fires.set(slot,loop);
    }
    loop.panner.positionX.value=point.x;
    loop.panner.positionY.value=point.y;
    loop.panner.positionZ.value=point.z;
    const level=handheld ? .5 : 2.4*Math.min(1,(22-distance)/7);
    if (loop.level!==level) {
      loop.level=level;
      loop.gain.gain.setTargetAtTime(level,ctx.currentTime,.055);
    }
  }

  thunder(distance:number) {
    const ctx=this.ctx, clip=this.clips.get("boom");
    if(ctx?.state!=="running" || !this.master || this.muted || !clip || distance>=2400)return;
    const source=ctx.createBufferSource(), gain=ctx.createGain(), filter=ctx.createBiquadFilter();
    source.buffer=clip;
    source.playbackRate.value=.48;
    filter.type="lowpass";
    filter.frequency.value=220;
    gain.gain.value=.22*(1-distance/2400);
    source.connect(filter).connect(gain).connect(this.master);
    source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
    source.start();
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
      void this.preload(this.ctx, "crackle").catch(console.warn);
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

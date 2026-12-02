import type { SoundName } from './types';

interface Tone {
  frequency: number;
  endFrequency?: number;
  duration: number;
  volume: number;
  type?: OscillatorType;
  delay?: number;
}

const SOUNDS: Record<SoundName, Tone[]> = {
  shoot: [{ frequency: 620, endFrequency: 380, duration: 0.055, volume: 0.055, type: 'triangle' }],
  pickup: [{ frequency: 780, endFrequency: 1120, duration: 0.08, volume: 0.12, type: 'sine' }],
  hit: [{ frequency: 150, endFrequency: 55, duration: 0.24, volume: 0.28, type: 'sawtooth' }],
  dash: [{ frequency: 240, endFrequency: 740, duration: 0.14, volume: 0.16, type: 'triangle' }],
  deliver: [
    { frequency: 392, endFrequency: 523, duration: 0.28, volume: 0.2, type: 'sine' },
    { frequency: 659, endFrequency: 784, duration: 0.34, volume: 0.16, type: 'sine', delay: 0.09 },
  ],
  upgrade: [
    { frequency: 440, endFrequency: 660, duration: 0.2, volume: 0.16, type: 'triangle' },
    { frequency: 660, endFrequency: 880, duration: 0.22, volume: 0.12, type: 'triangle', delay: 0.08 },
  ],
  boss: [
    { frequency: 110, endFrequency: 72, duration: 0.65, volume: 0.26, type: 'sawtooth' },
    { frequency: 165, endFrequency: 110, duration: 0.65, volume: 0.12, type: 'square', delay: 0.08 },
  ],
  win: [
    { frequency: 523, duration: 0.35, volume: 0.18, type: 'sine' },
    { frequency: 659, duration: 0.4, volume: 0.18, type: 'sine', delay: 0.13 },
    { frequency: 784, duration: 0.55, volume: 0.2, type: 'sine', delay: 0.26 },
  ],
  lose: [
    { frequency: 260, endFrequency: 190, duration: 0.4, volume: 0.2, type: 'triangle' },
    { frequency: 180, endFrequency: 90, duration: 0.55, volume: 0.18, type: 'triangle', delay: 0.22 },
  ],
};

export class Soundscape {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled = true;
  private lastShot = 0;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(enabled ? 0.5 : 0, this.context.currentTime, 0.02);
    }
  }

  async unlock(): Promise<void> {
    if (!this.context) {
      const AudioContextClass = window.AudioContext;
      if (!AudioContextClass) return;
      this.context = new AudioContextClass();
      this.master = this.context.createGain();
      this.master.gain.value = this.enabled ? 0.5 : 0;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') {
      await this.context.resume();
    }
  }

  play(name: SoundName): void {
    if (!this.enabled || !this.context || !this.master || this.context.state !== 'running') return;
    if (name === 'shoot') {
      const now = performance.now();
      if (now - this.lastShot < 75) return;
      this.lastShot = now;
    }

    for (const tone of SOUNDS[name]) {
      const start = this.context.currentTime + (tone.delay ?? 0);
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = tone.type ?? 'sine';
      oscillator.frequency.setValueAtTime(tone.frequency, start);
      if (tone.endFrequency) {
        oscillator.frequency.exponentialRampToValueAtTime(tone.endFrequency, start + tone.duration);
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(tone.volume, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.duration);
      oscillator.connect(gain);
      gain.connect(this.master);
      oscillator.start(start);
      oscillator.stop(start + tone.duration + 0.02);
    }
  }

  destroy(): void {
    void this.context?.close();
    this.context = null;
    this.master = null;
  }
}

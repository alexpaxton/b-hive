export interface SpringConfig {
  stiffness: number;
  damping: number;
}

const MAX_STEP = 1 / 120;
const REST_DISTANCE = 0.01;
const REST_SPEED = 0.01;

/** A damped spring that moves one number toward a target. */
export class Spring {
  velocity = 0;
  target: number;

  constructor(
    public value: number,
    public config: SpringConfig,
  ) {
    this.target = value;
  }

  /** Jumps to a value with no animation. */
  set(value: number): void {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }

  get atRest(): boolean {
    return (
      Math.abs(this.target - this.value) < REST_DISTANCE && Math.abs(this.velocity) < REST_SPEED
    );
  }

  /** Moves the spring forward by dt seconds. Returns true while it still moves. */
  step(dt: number): boolean {
    if (this.atRest) {
      this.value = this.target;
      this.velocity = 0;
      return false;
    }
    let left = dt;
    while (left > 0) {
      const h = Math.min(left, MAX_STEP);
      const force =
        this.config.stiffness * (this.target - this.value) - this.config.damping * this.velocity;
      this.velocity += force * h;
      this.value += this.velocity * h;
      left -= h;
    }
    return true;
  }
}

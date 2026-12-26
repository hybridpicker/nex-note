/**
 * A place for a value that is worked out when it is first read. The pointer maps of a drawing take time
 * that grows with the score, and an edit from the keys needs only some of them.
 */
export class LazyRef<T> {
  private make: (() => T) | null = null;

  constructor(private value: T) {}

  get current(): T {
    if (this.make) {
      const make = this.make;
      this.make = null;
      this.value = make();
    }
    return this.value;
  }

  set current(value: T) {
    this.make = null;
    this.value = value;
  }

  /** Leaves the work to the first reader; a value set before that takes its place. */
  later(make: () => T) {
    this.make = make;
  }

  /** The value as it stands, without the work that was left for later. */
  forget(): T {
    this.make = null;
    return this.value;
  }
}

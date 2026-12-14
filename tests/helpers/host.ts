/** Creates configurable host globals with descriptor-preserving restoration. */
export function createHostMocks(): {
  setGlobal(name: string, value: unknown): void;
  restore(): void;
} {
  const saved = new Map<string, PropertyDescriptor | undefined>();

  function setGlobal(name: string, value: unknown): void {
    if (!saved.has(name)) {
      saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    }
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value,
    });
  }

  function restore(): void {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
    saved.clear();
  }

  return {setGlobal, restore};
}

/** Installs configurable host globals and returns a descriptor-preserving restore function. */
export function installGlobals(values: Record<string, unknown>): () => void {
  const mocks = createHostMocks();
  for (const [name, value] of Object.entries(values)) {
    mocks.setGlobal(name, value);
  }
  return mocks.restore;
}

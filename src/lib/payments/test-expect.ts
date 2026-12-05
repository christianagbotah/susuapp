import assert from 'node:assert/strict';

export function expect(actual: unknown) {
  return {
    toBe(expected: unknown) {
      assert.equal(actual, expected);
    },
    toEqual(expected: unknown) {
      assert.deepEqual(actual, expected);
    },
    toHaveLength(expected: number) {
      assert.equal((actual as { length?: number } | null)?.length, expected);
    },
    toMatchObject(expected: Record<string, unknown>) {
      const value = actual as Record<string, unknown> | null;
      for (const [key, item] of Object.entries(expected)) assert.deepEqual(value?.[key], item);
    },
    toContain(expected: string) {
      assert.ok(typeof actual === 'string' && actual.includes(expected));
    },
    toBeDefined() {
      assert.notEqual(actual, undefined);
    },
  };
}

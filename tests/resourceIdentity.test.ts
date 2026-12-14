import {describe, expect, test} from 'bun:test';
import {findByResourceId, makeResourceIds} from '@/lib/resourceUri';

describe('MCP resource identity', () => {
  const first = {
    uuid: 'aaaaaaaa-1111-1111-1111-111111111111',
    name: 'Main Skin',
  };
  const second = {
    uuid: 'bbbbbbbb-2222-2222-2222-222222222222',
    name: 'Main Skin',
  };

  test('emits and resolves collision-qualified resource IDs', () => {
    const items = [first, second];
    expect(makeResourceIds(items)).toEqual([
      'main-skin~aaaaaaaa',
      'main-skin~bbbbbbbb',
    ]);
    expect(findByResourceId(items, 'main-skin~aaaaaaaa')).toBe(first);
  });

  test('rejects ambiguous exact names and bare slugs', () => {
    const items = [first, second];
    expect(() => findByResourceId(items, 'Main Skin')).toThrow(/ambiguous/i);
    expect(() => findByResourceId(items, 'main-skin')).toThrow(/ambiguous/i);
  });

  test('rejects duplicated UUIDs instead of choosing the first object', () => {
    const duplicate = {...second, uuid: first.uuid};
    expect(() => findByResourceId([first, duplicate], first.uuid)).toThrow(
      /UUID.*duplicated/i,
    );
    expect(() => makeResourceIds([first, duplicate])).toThrow(
      /UUID.*duplicated/i,
    );
  });

  test("a name matching another resource's UUID cannot shadow its identity", () => {
    const items = [first, {...second, name: first.uuid}];
    const ids = makeResourceIds(items);
    expect(findByResourceId(items, ids[1])).toBe(items[1]);
  });

  test('builds IDs with one linear read of each UUID and name', () => {
    let uuidReads = 0;
    let nameReads = 0;
    const items = Array.from({length: 100}, (_, index) => ({
      get uuid() {
        uuidReads++;
        return `uuid-${index}`;
      },
      get name() {
        nameReads++;
        return `Item ${index}`;
      },
    }));

    const ids = makeResourceIds(items);

    expect(ids).toHaveLength(items.length);
    expect(uuidReads).toBe(items.length);
    expect(nameReads).toBe(items.length);
  });

  test('uses full UUIDs when colliding slugs also share the short UUID prefix', () => {
    const first = {
      uuid: 'aaaaaaaa-1111-1111-1111-111111111111',
      name: 'Main Skin',
    };
    const second = {
      uuid: 'aaaaaaaa-2222-2222-2222-222222222222',
      name: 'Main Skin',
    };
    const items = [first, second];
    const ids = makeResourceIds(items);

    expect(ids).toEqual([
      `main-skin~${first.uuid}`,
      `main-skin~${second.uuid}`,
    ]);
    expect(findByResourceId(items, ids[0])).toBe(first);
    expect(findByResourceId(items, ids[1])).toBe(second);
  });
});

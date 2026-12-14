import {afterEach, describe, expect, test} from 'bun:test';
import {
  armatureTools,
  assertMatchingArmature,
  assertMeshWeightVertexKeys,
  setVertexWeightsBatchParameters,
} from '@/server/tools/armature';
import {installGlobals} from './helpers/host';

let restoreHostGlobals: (() => void) | undefined;

afterEach(() => {
  restoreHostGlobals?.();
  restoreHostGlobals = undefined;
});

describe('armature weight validation', () => {
  test('requires the mesh and bone to belong to the same armature', () => {
    const rig = {uuid: 'rig-a', name: 'Rig A'};
    expect(() =>
      assertMatchingArmature('Mesh', 'Bone', rig, rig),
    ).not.toThrow();
    expect(() =>
      assertMatchingArmature('Mesh', 'Bone', rig, {
        uuid: 'rig-b',
        name: 'Rig B',
      }),
    ).toThrow('not mesh "Mesh"\'s armature "Rig A"');
    expect(() =>
      assertMatchingArmature('Mesh', 'Bone', undefined, rig),
    ).toThrow('Mesh "Mesh" is not associated with an armature.');
  });

  test('rejects missing mesh vertex keys before mutation', () => {
    expect(() =>
      assertMeshWeightVertexKeys('Mesh', {a: [0, 0, 0]}, ['a', 'missing']),
    ).toThrow('Mesh "Mesh" has no vertex key: missing.');
  });

  test('rejects an empty batch', () => {
    expect(
      setVertexWeightsBatchParameters.safeParse({
        bone_id: 'Bone',
        mesh_id: 'Mesh',
        weights: {},
      }).success,
    ).toBe(false);
  });
});

describe('armature bone selection', () => {
  function fixture() {
    class Bone {
      static all: Bone[] = [];
      selected = false;
      markArguments: boolean[] = [];
      children: Bone[] = [];

      constructor(
        readonly uuid: string,
        readonly name: string,
      ) {}

      forEachChild(callback: (bone: Bone) => void) {
        for (const child of this.children) {
          callback(child);
          child.forEachChild(callback);
        }
      }

      markAsSelected(includeDescendants: boolean) {
        this.markArguments.push(includeDescendants);
        this.selected = true;
      }
    }
    class Armature {
      static all: Armature[] = [];

      constructor(
        readonly uuid: string,
        readonly name: string,
        readonly bones: Bone[],
      ) {}

      getAllBones() {
        return this.bones;
      }
    }

    let selectionSave: object | undefined;
    let initCount = 0;
    let finishCount = 0;
    const bones = [
      new Bone('root', 'Root'),
      new Bone('child', 'Child'),
      new Bone('grandchild', 'Grandchild'),
      new Bone('other', 'Other'),
    ];
    bones[0].children = [bones[1]];
    bones[1].children = [bones[2]];
    Bone.all = bones;
    Armature.all = [new Armature('rig', 'Rig', bones.slice(0, 3))];

    restoreHostGlobals = installGlobals({
      Armature,
      ArmatureBone: Bone,
      Undo: {
        get current_selection_save() {
          return selectionSave;
        },
        initSelection() {
          initCount++;
          selectionSave = {};
          return selectionSave;
        },
        finishSelection() {
          finishCount++;
          selectionSave = undefined;
        },
        cancelSelection() {
          selectionSave = undefined;
        },
      },
      unselectAllElements() {
        bones.forEach(bone => (bone.selected = false));
      },
      updateSelection() {},
    });

    return {
      bones,
      get initCount() {
        return initCount;
      },
      get finishCount() {
        return finishCount;
      },
    };
  }

  const tool = armatureTools.find(
    item => item.name === 'select_armature_bones',
  )!;

  test('validates the entire request before clearing the current selection', async () => {
    const host = fixture();
    host.bones[3].selected = true;

    await expect(
      tool.execute(tool.parameters.parse({ids: ['root', 'missing']}), {
        project: null,
      }),
    ).rejects.toThrow('Armature bone "missing" was not found');

    expect(host.bones[3].selected).toBe(true);
    expect(host.initCount).toBe(0);
    expect(host.finishCount).toBe(0);
  });

  test('selects deduplicated bones and descendants in one host selection edit', async () => {
    const host = fixture();
    host.bones[3].selected = true;

    const result = await tool.execute(
      tool.parameters.parse({
        ids: ['root', 'child'],
        include_descendants: true,
      }),
      {project: null},
    );

    expect(host.bones.map(bone => bone.selected)).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(host.bones.slice(0, 3).map(bone => bone.markArguments)).toEqual([
      [false],
      [false],
      [false],
    ]);
    expect(JSON.parse(result as string).bones).toHaveLength(3);
    expect(host.initCount).toBe(1);
    expect(host.finishCount).toBe(1);
  });

  test('preserves existing selection when clear_selection is false', async () => {
    const host = fixture();
    host.bones[3].selected = true;

    await tool.execute(
      tool.parameters.parse({ids: ['root'], clear_selection: false}),
      {project: null},
    );

    expect(host.bones.map(bone => bone.selected)).toEqual([
      true,
      false,
      false,
      true,
    ]);
    expect(host.initCount).toBe(1);
    expect(host.finishCount).toBe(1);
  });
});

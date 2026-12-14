import {afterEach, expect, test} from 'bun:test';
import {elementTools} from '@/server/tools/element';
import {installGlobals} from './helpers/host';

let restoreHostGlobals: (() => void) | undefined;

afterEach(() => {
  restoreHostGlobals?.();
  restoreHostGlobals = undefined;
});

const tool = elementTools.find(item => item.name === 'select_all_of_type')!;

function fixture({historyEnabled = true} = {}) {
  class CubeNode {
    static all: CubeNode[] = [];
    selected = false;

    constructor(
      readonly uuid: string,
      readonly name: string,
      readonly parent?: GroupNode,
    ) {}

    markAsSelected() {
      this.selected = true;
    }
  }
  class MeshNode {
    static all: MeshNode[] = [];
    selected = false;

    constructor(
      readonly uuid: string,
      readonly name: string,
    ) {}

    markAsSelected() {
      this.selected = true;
    }
  }
  class GroupNode {
    static all: GroupNode[] = [];
    static multi_selected = {
      items: [] as GroupNode[],
      safePush(group: GroupNode) {
        this.items.push(group);
      },
    };
    selected = false;
    children: Array<CubeNode | GroupNode> = [];

    constructor(
      readonly uuid: string,
      readonly name: string,
      readonly parent?: GroupNode,
    ) {}
  }

  let failUpdate = false;
  let initCount = 0;
  let finishCount = 0;
  let cancelCount = 0;
  let snapshot: {selected: boolean[]; groups: GroupNode[]} | undefined;
  const allNodes = () => [...CubeNode.all, ...MeshNode.all, ...GroupNode.all];
  const undo = {
    get current_selection_save() {
      return snapshot;
    },
    initSelection() {
      initCount++;
      if (!historyEnabled) return undefined;
      snapshot = {
        selected: allNodes().map(node => node.selected),
        groups: [...GroupNode.multi_selected.items],
      };
      return snapshot;
    },
    finishSelection() {
      finishCount++;
      snapshot = undefined;
    },
    cancelSelection(revert: boolean) {
      cancelCount++;
      if (revert && snapshot) {
        allNodes().forEach((node, index) => {
          node.selected = snapshot!.selected[index];
        });
        GroupNode.multi_selected.items.splice(0, Infinity, ...snapshot.groups);
      }
      snapshot = undefined;
    },
  };

  restoreHostGlobals = installGlobals({
    Cube: CubeNode,
    Mesh: MeshNode,
    Group: GroupNode,
    Undo: undo,
    unselectAllElements() {
      for (const node of allNodes()) node.selected = false;
      GroupNode.multi_selected.items.length = 0;
    },
    updateSelection() {
      if (failUpdate) throw new Error('selection update failed');
    },
  });

  return {
    CubeNode,
    MeshNode,
    GroupNode,
    setFailUpdate(value: boolean) {
      failUpdate = value;
    },
    get initCount() {
      return initCount;
    },
    get finishCount() {
      return finishCount;
    },
    get cancelCount() {
      return cancelCount;
    },
  };
}

async function select(
  type: 'cube' | 'mesh' | 'group',
  add_to_selection = false,
) {
  return tool.execute(tool.parameters.parse({type, add_to_selection}), {
    project: null,
  });
}

test('add mode preserves an already selected element', async () => {
  const {CubeNode} = fixture();
  const existing = new CubeNode('existing', 'Existing');
  const next = new CubeNode('next', 'Next');
  existing.selected = true;
  CubeNode.all = [existing, next];

  await select('cube', true);

  expect(existing.selected).toBe(true);
  expect(next.selected).toBe(true);
});

test('replace mode clears previous element and group selection', async () => {
  const {CubeNode, MeshNode, GroupNode} = fixture();
  const oldCube = new CubeNode('cube', 'Old cube');
  const oldGroup = new GroupNode('group', 'Old group');
  const target = new MeshNode('mesh', 'Target');
  oldCube.selected = true;
  oldGroup.selected = true;
  GroupNode.multi_selected.items.push(oldGroup);
  CubeNode.all = [oldCube];
  GroupNode.all = [oldGroup];
  MeshNode.all = [target];

  await select('mesh');

  expect(oldCube.selected).toBe(false);
  expect(oldGroup.selected).toBe(false);
  expect(GroupNode.multi_selected.items).toEqual([]);
  expect(target.selected).toBe(true);
});

test('selecting a group does not select its descendants', async () => {
  const {CubeNode, GroupNode} = fixture();
  const group = new GroupNode('group', 'Group');
  const child = new CubeNode('child', 'Child', group);
  group.children.push(child);
  GroupNode.all = [group];
  CubeNode.all = [child];

  await select('group');

  expect(group.selected).toBe(true);
  expect(GroupNode.multi_selected.items).toEqual([group]);
  expect(child.selected).toBe(false);
});

test('selection still changes when selection history is disabled', async () => {
  const host = fixture({
    historyEnabled: false,
  });
  const {CubeNode} = host;
  const cube = new CubeNode('cube', 'Cube');
  CubeNode.all = [cube];

  await select('cube');

  expect(cube.selected).toBe(true);
  expect(host.initCount).toBe(1);
  expect(host.finishCount).toBe(0);
  expect(host.cancelCount).toBe(0);
});

test('a failed update rolls back selection changes from the operation', async () => {
  const host = fixture();
  const {CubeNode, GroupNode, setFailUpdate} = host;
  const cube = new CubeNode('cube', 'Previously selected');
  const group = new GroupNode('group', 'Previously selected group');
  cube.selected = true;
  group.selected = true;
  GroupNode.multi_selected.items.push(group);
  CubeNode.all = [cube];
  GroupNode.all = [group];
  setFailUpdate(true);

  await expect(select('cube')).rejects.toThrow('selection update failed');

  expect(cube.selected).toBe(true);
  expect(group.selected).toBe(true);
  expect(GroupNode.multi_selected.items).toEqual([group]);
  expect(host.cancelCount).toBe(1);
  expect(host.finishCount).toBe(0);
});

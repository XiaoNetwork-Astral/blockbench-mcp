import {describe, expect, test} from 'bun:test';
import {meshTools} from '@/server/tools/mesh';
import {installGlobals} from './helpers/host';

// A minimal host model exercises the public tool boundary and its geometry updates.
class HostFace {
  vertices: string[];
  uv: Record<string, number[]>;

  constructor(
    _mesh: unknown,
    source: {vertices?: string[]; uv?: Record<string, number[]>} = {},
  ) {
    this.vertices = [...(source.vertices ?? [])];
    this.uv = {...source.uv};
  }

  extend(data: {vertices: string[]; uv?: Record<string, number[]>}) {
    this.vertices = [...data.vertices];
    if (data.uv) this.uv = {...data.uv};
    return this;
  }

  getNormal() {
    return [0, 0, 1];
  }

  getSortedVertices() {
    return [...this.vertices];
  }

  getEdges() {
    return this.vertices.map((v, i) => [
      v,
      this.vertices[(i + 1) % this.vertices.length],
    ]);
  }
}

function host() {
  const vertices: Record<string, number[]> = {
    a: [0, 0, 0],
    b: [2, 0, 0],
    c: [0, 2, 0],
  };
  const faces: Record<string, HostFace> = {
    f: new HostFace(null, {
      vertices: ['a', 'b', 'c'],
      uv: {a: [0, 0], b: [2, 0], c: [0, 2]},
    }),
  };
  const selectedVertices: string[] = [];
  const selectedFaces = ['f'];
  const selectedEdges: string[][] = [];
  let vertexCount = 0;
  let faceCount = 0;
  const calls: string[] = [];
  const mesh = {
    uuid: 'mesh-1',
    name: 'Mesh',
    vertices,
    faces,
    getSelectedVertices: () => selectedVertices,
    getSelectedFaces: () => selectedFaces,
    getSelectedEdges: () => selectedEdges,
    addVertices: (...positions: number[][]) =>
      positions.map(position => {
        const key = `v${vertexCount++}`;
        vertices[key] = position;
        return key;
      }),
    addFaces: (...added: HostFace[]) =>
      added.map(face => {
        const key = `f${faceCount++}`;
        faces[key] = face;
        return key;
      }),
    preview_controller: {
      updateGeometry: () => calls.push('geometry'),
      updateUV: () => calls.push('uv'),
    },
  };
  let snapshot:
    | {
        vertices: Record<string, number[]>;
        faces: Record<string, HostFace>;
        selected: string[];
      }
    | undefined;
  const undo = {
    current_save: undefined as object | undefined,
    current_selection_save: undefined as object | undefined,
    initEdit: () => {
      calls.push('begin');
      snapshot = {
        vertices: Object.fromEntries(
          Object.entries(vertices).map(([k, v]) => [k, [...v]]),
        ),
        faces: Object.fromEntries(
          Object.entries(faces).map(([k, f]) => [k, new HostFace(null, f)]),
        ),
        selected: [...selectedFaces],
      };
      undo.current_save = {};
      undo.current_selection_save = {};
    },
    finishEdit: (label: string) => {
      calls.push(label);
      undo.current_save = undefined;
    },
    cancelEdit: (revert: boolean) => {
      calls.push(`cancel edit ${revert}`);
      if (revert && snapshot) {
        for (const k of Object.keys(vertices)) delete vertices[k];
        for (const k of Object.keys(faces)) delete faces[k];
        Object.assign(vertices, snapshot.vertices);
        Object.assign(faces, snapshot.faces);
      }
      undo.current_save = undefined;
    },
    cancelSelection: (revert: boolean) => {
      calls.push(`cancel selection ${revert}`);
      if (revert && snapshot)
        selectedFaces.splice(0, selectedFaces.length, ...snapshot.selected);
      undo.current_selection_save = undefined;
    },
  };
  const globals = {
    Mesh: {all: [mesh]},
    MeshFace: HostFace,
    Undo: undo,
    Canvas: {updateView: () => calls.push('view')},
  };
  const restore = installGlobals(globals);
  return {mesh, calls, undo, restore};
}

describe('mesh geometry tools', () => {
  test('extrudes a selected face and refreshes the host', async () => {
    const h = host();
    try {
      const tool = meshTools.find(entry => entry.name === 'extrude_mesh')!;
      const result = JSON.parse(
        (await tool.execute(
          tool.parameters.parse({
            mesh_id: 'mesh-1',
            mode: 'faces',
            distance: 2,
          }),
          {project: null},
        )) as string,
      );
      expect(result.added_vertices).toHaveLength(3);
      expect(result.added_faces).toHaveLength(3);
      expect(h.mesh.vertices[result.added_vertices[0]]).toEqual([0, 0, 2]);
      expect(h.mesh.getSelectedFaces()).toEqual(['f']);
      expect(h.calls).toEqual([
        'begin',
        'geometry',
        'uv',
        'view',
        'Extrude mesh selection',
        'cancel selection false',
      ]);
    } finally {
      h.restore();
    }
  });

  test('subdivides a triangle and rejects a missing selected face before geometry changes', async () => {
    const h = host();
    try {
      const tool = meshTools.find(entry => entry.name === 'subdivide_mesh')!;
      const args = tool.parameters.parse({mesh_id: 'mesh-1', cuts: 1});
      const result = JSON.parse(
        (await tool.execute(args, {project: null})) as string,
      );
      expect(result.result_faces).toHaveLength(4);
      expect(result.added_vertices).toHaveLength(3);
      expect(h.mesh.getSelectedFaces()).toEqual(result.result_faces);
      expect(h.undo.current_selection_save).toBeUndefined();
      h.mesh.getSelectedFaces().splice(0, 4, 'missing');
      const before = Object.keys(h.mesh.vertices).length;
      await expect(tool.execute(args, {project: null})).rejects.toThrow(
        'Selected mesh face key "missing" no longer exists.',
      );
      expect(Object.keys(h.mesh.vertices)).toHaveLength(before);
      expect(h.calls.slice(-3)).toEqual([
        'begin',
        'cancel edit true',
        'cancel selection true',
      ]);
      expect(h.undo.current_selection_save).toBeUndefined();
    } finally {
      h.restore();
    }
  });

  test.each(['delete_mesh_elements', 'merge_mesh_vertices'])(
    '%s releases its selection token',
    async name => {
      const h = host();
      try {
        const tool = meshTools.find(entry => entry.name === name)!;
        const args =
          name === 'delete_mesh_elements'
            ? {mesh_id: 'mesh-1', mode: 'faces'}
            : {mesh_id: 'mesh-1', selected_only: false, threshold: 3};
        await tool.execute(tool.parameters.parse(args), {project: null});
        expect(h.undo.current_selection_save).toBeUndefined();
        expect(h.calls.slice(-2)).toEqual([
          name === 'delete_mesh_elements'
            ? 'Delete mesh elements'
            : 'Merge mesh vertices',
          'cancel selection false',
        ]);
      } finally {
        h.restore();
      }
    },
  );

  test.each(['edit', 'selection'])(
    'does not overwrite an existing %s edit',
    async kind => {
      const h = host();
      try {
        const token = {};
        if (kind === 'edit') h.undo.current_save = token;
        else h.undo.current_selection_save = token;
        const tool = meshTools.find(entry => entry.name === 'extrude_mesh')!;
        await expect(
          tool.execute(tool.parameters.parse({mesh_id: 'mesh-1'}), {
            project: null,
          }),
        ).rejects.toThrow('another Undo edit or selection edit');
        expect(
          kind === 'edit' ? h.undo.current_save : h.undo.current_selection_save,
        ).toBe(token);
        expect(h.calls).toEqual([]);
      } finally {
        h.restore();
      }
    },
  );

  test('rolls back geometry and selection if preview refresh fails', async () => {
    const h = host();
    try {
      h.mesh.preview_controller.updateGeometry = () => {
        throw new Error('preview failed');
      };
      const tool = meshTools.find(entry => entry.name === 'subdivide_mesh')!;
      await expect(
        tool.execute(tool.parameters.parse({mesh_id: 'mesh-1'}), {
          project: null,
        }),
      ).rejects.toThrow('preview failed');
      expect(Object.keys(h.mesh.vertices)).toEqual(['a', 'b', 'c']);
      expect(Object.keys(h.mesh.faces)).toEqual(['f']);
      expect(h.mesh.getSelectedFaces()).toEqual(['f']);
      expect(h.undo.current_save).toBeUndefined();
      expect(h.undo.current_selection_save).toBeUndefined();
    } finally {
      h.restore();
    }
  });

  test('selection tool leaves an existing selection edit untouched', async () => {
    const h = host();
    try {
      const token = {};
      h.undo.current_selection_save = token;
      const tool = meshTools.find(
        entry => entry.name === 'select_mesh_elements',
      )!;
      await expect(
        tool.execute(tool.parameters.parse({mesh_id: 'mesh-1', mode: 'face'}), {
          project: null,
        }),
      ).rejects.toThrow('another Undo edit or selection edit');
      expect(h.undo.current_selection_save).toBe(token);
      expect(h.calls).toEqual([]);
    } finally {
      h.restore();
    }
  });

  test('leaves a replacement selection token owned by the host untouched', async () => {
    const h = host();
    try {
      const replacement = {};
      h.mesh.preview_controller.updateUV = () => {
        h.undo.current_selection_save = replacement;
        return 0;
      };
      const tool = meshTools.find(entry => entry.name === 'extrude_mesh')!;
      await tool.execute(tool.parameters.parse({mesh_id: 'mesh-1'}), {
        project: null,
      });
      expect(h.undo.current_selection_save).toBe(replacement);
      expect(h.calls).not.toContain('cancel selection false');
    } finally {
      h.restore();
    }
  });
});

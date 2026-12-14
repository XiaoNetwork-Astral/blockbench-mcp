import {
  assertMeshVertexKeys,
  meshEdgeId,
  replaceArray,
  uniqueKeys,
  type MeshEdge,
} from '@/lib/meshEditing';
import {requireIdleUndo} from '@/lib/undoSafety';

export function editMeshGeometry<T>(
  mesh: Mesh,
  label: string,
  edit: () => T,
): T {
  const undo = requireIdleUndo();
  undo.initEdit({elements: [mesh], selection: true});
  const editToken = undo.current_save;
  const selectionToken = undo.current_selection_save;
  let committed = false;
  try {
    const result = edit();
    updateMeshGeometry(mesh);
    if (!editToken || undo.current_save !== editToken) {
      throw new Error('The mesh Undo edit is no longer active.');
    }
    undo.finishEdit(label);
    committed = true;
    return result;
  } finally {
    if (!committed && editToken && undo.current_save === editToken) {
      undo.cancelEdit(true);
    }
    // Blockbench can retain this snapshot after including it in an edit.
    if (selectionToken && undo.current_selection_save === selectionToken) {
      undo.cancelSelection(!committed);
    }
  }
}

type MeshSelectionSnapshot = {
  vertices: string[];
  edges: MeshEdge[];
  faces: string[];
};

export function selectionSnapshot(mesh: Mesh): MeshSelectionSnapshot {
  return {
    vertices: [...mesh.getSelectedVertices()],
    edges: mesh.getSelectedEdges().map(edge => [edge[0], edge[1]]),
    faces: [...mesh.getSelectedFaces()],
  };
}

export function updateMeshGeometry(mesh: Mesh): void {
  mesh.preview_controller.updateGeometry(mesh);
  mesh.preview_controller.updateUV(mesh);
  Canvas.updateView({
    elements: [mesh],
    selection: true,
    element_aspects: {geometry: true, uv: true, faces: true},
  });
}

function faceNormal(
  mesh: Mesh,
  vertexKey: string,
  faceKeys: readonly string[],
): [number, number, number] {
  const normals = faceKeys
    .map(key => mesh.faces[key])
    .filter(face => face?.vertices.includes(vertexKey))
    .map(face => face.getNormal(true));
  if (!normals.length) {
    for (const face of Object.values(mesh.faces)) {
      if (face.vertices.includes(vertexKey) && face.vertices.length >= 3) {
        normals.push(face.getNormal(true));
      }
    }
  }
  const result: [number, number, number] = [0, 0, 0];
  for (const normal of normals) {
    result[0] += normal[0];
    result[1] += normal[1];
    result[2] += normal[2];
  }
  const length = Math.hypot(...result);
  if (!length) return [0, 1, 0];
  return [result[0] / length, result[1] / length, result[2] / length];
}

export function extrudeSelection(
  mesh: Mesh,
  mode: 'faces' | 'edges' | 'vertices',
  distance: number,
) {
  const selectedFaces = mode === 'faces' ? [...mesh.getSelectedFaces()] : [];
  const selectedEdges =
    mode === 'edges'
      ? mesh.getSelectedEdges().map(edge => [edge[0], edge[1]] as MeshEdge)
      : [];
  let originalVertices =
    mode === 'vertices' ? [...mesh.getSelectedVertices()] : [];
  if (mode === 'faces') {
    if (!selectedFaces.length)
      throw new Error('Select at least one mesh face before extrusion.');
    const invalidFace = selectedFaces.find(key => !mesh.faces[key]);
    if (invalidFace)
      throw new Error(
        `Selected mesh face key "${invalidFace}" no longer exists.`,
      );
    originalVertices = uniqueKeys(
      selectedFaces.flatMap(key => mesh.faces[key].vertices),
    );
  } else if (mode === 'edges') {
    if (!selectedEdges.length)
      throw new Error('Select at least one mesh edge before extrusion.');
    originalVertices = uniqueKeys(selectedEdges.flat());
  }
  assertMeshVertexKeys(mesh.vertices, originalVertices);

  const newVertexKeys = mesh.addVertices(
    ...originalVertices.map(key => {
      const source = mesh.vertices[key];
      const normal = faceNormal(mesh, key, selectedFaces);
      return [
        source[0] + normal[0] * distance,
        source[1] + normal[1] * distance,
        source[2] + normal[2] * distance,
      ] as ArrayVector3;
    }),
  );
  const replacement = new Map(
    originalVertices.map((key, index) => [key, newVertexKeys[index]]),
  );
  const newFaceKeys: string[] = [];

  if (mode === 'faces') {
    const boundaryEdges = new Map<
      string,
      {edge: MeshEdge; face: MeshFace; count: number}
    >();
    for (const key of selectedFaces) {
      const face = mesh.faces[key];
      for (const edge of face.getEdges()) {
        const id = meshEdgeId(edge);
        const existing = boundaryEdges.get(id);
        if (existing) existing.count += 1;
        else boundaryEdges.set(id, {edge, face, count: 1});
      }
      const oldVertices = [...face.vertices];
      const oldUv = {...face.uv};
      face.vertices = oldVertices.map(vertexKey => replacement.get(vertexKey)!);
      face.uv = Object.fromEntries(
        oldVertices.map(vertexKey => [
          replacement.get(vertexKey)!,
          oldUv[vertexKey] ?? [0, 0],
        ]),
      );
    }
    for (const {
      edge: [first, second],
      face,
      count,
    } of boundaryEdges.values()) {
      if (count !== 1) continue;
      const nextFirst = replacement.get(first)!;
      const nextSecond = replacement.get(second)!;
      const side = new MeshFace(mesh, face).extend({
        vertices: [nextSecond, nextFirst, first, second],
        uv: {
          [nextSecond]: face.uv[nextSecond] ?? [0, 0],
          [nextFirst]: face.uv[nextFirst] ?? [0, 0],
          [first]: face.uv[nextFirst] ?? [0, 0],
          [second]: face.uv[nextSecond] ?? [0, 0],
        },
      });
      newFaceKeys.push(...mesh.addFaces(side));
    }
    replaceArray(mesh.getSelectedFaces(true), selectedFaces);
  } else if (mode === 'edges') {
    for (const [first, second] of selectedEdges) {
      const adjacent = Object.values(mesh.faces).find(
        face => face.vertices.includes(first) && face.vertices.includes(second),
      );
      const side = new MeshFace(mesh, adjacent ?? {}).extend({
        vertices: [
          replacement.get(first)!,
          replacement.get(second)!,
          second,
          first,
        ],
      });
      newFaceKeys.push(...mesh.addFaces(side));
    }
    replaceArray(
      mesh.getSelectedEdges(true),
      selectedEdges.map(([first, second]) => [
        replacement.get(first)!,
        replacement.get(second)!,
      ]),
    );
  } else {
    for (const key of originalVertices) {
      newFaceKeys.push(
        ...mesh.addFaces(
          new MeshFace(mesh, {
            vertices: [key, replacement.get(key)!],
            uv: {},
          }),
        ),
      );
    }
  }
  replaceArray(mesh.getSelectedVertices(true), newVertexKeys);
  return {newVertexKeys, newFaceKeys, selectedFaces};
}

function interpolate(
  first: readonly number[],
  second: readonly number[],
  ratio: number,
): ArrayVector3 {
  return [
    first[0] + (second[0] - first[0]) * ratio,
    first[1] + (second[1] - first[1]) * ratio,
    first[2] + (second[2] - first[2]) * ratio,
  ];
}

function interpolateUv(
  first: readonly number[] | undefined,
  second: readonly number[] | undefined,
  ratio: number,
): ArrayVector2 {
  const a = first ?? [0, 0];
  const b = second ?? [0, 0];
  return [a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio];
}

export function subdivideFaces(
  mesh: Mesh,
  faceKeys: readonly string[],
  cuts: number,
) {
  if (!faceKeys.length)
    throw new Error('Select at least one mesh face before subdivision.');
  const invalid = faceKeys.find(key => !mesh.faces[key]);
  if (invalid)
    throw new Error(`Selected mesh face key "${invalid}" no longer exists.`);
  const unsupported = faceKeys.find(
    key => ![2, 3, 4].includes(mesh.faces[key].vertices.length),
  );
  if (unsupported)
    throw new Error(
      `Mesh face "${unsupported}" has an unsupported vertex count for subdivision.`,
    );

  const segments = cuts + 1;
  const edgeCache = new Map<string, string>();
  const createdVertices: string[] = [];
  const resultFaceKeys: string[] = [];

  const edgePoint = (first: string, second: string, step: number): string => {
    if (step === 0) return first;
    if (step === segments) return second;
    const forward = first < second;
    const normalizedStep = forward ? step : segments - step;
    const id = `${meshEdgeId([first, second])}\u0000${normalizedStep}/${segments}`;
    const existing = edgeCache.get(id);
    if (existing) return existing;
    const [key] = mesh.addVertices(
      interpolate(mesh.vertices[first], mesh.vertices[second], step / segments),
    );
    edgeCache.set(id, key);
    createdVertices.push(key);
    return key;
  };

  for (const faceKey of faceKeys) {
    const face = mesh.faces[faceKey];
    const vertices = face.getSortedVertices();
    const polygons: Array<{
      vertices: string[];
      uv: Record<string, ArrayVector2>;
    }> = [];
    const internal = new Map<string, string>();
    const internalPoint = (id: string, position: ArrayVector3): string => {
      const existing = internal.get(id);
      if (existing) return existing;
      const [key] = mesh.addVertices(position);
      internal.set(id, key);
      createdVertices.push(key);
      return key;
    };

    if (vertices.length === 2) {
      const chain = Array.from({length: segments + 1}, (_, step) =>
        edgePoint(vertices[0], vertices[1], step),
      );
      for (let index = 0; index < segments; index += 1) {
        const first = chain[index];
        const second = chain[index + 1];
        polygons.push({
          vertices: [first, second],
          uv: {
            [first]: interpolateUv(
              face.uv[vertices[0]],
              face.uv[vertices[1]],
              index / segments,
            ),
            [second]: interpolateUv(
              face.uv[vertices[0]],
              face.uv[vertices[1]],
              (index + 1) / segments,
            ),
          },
        });
      }
    } else if (vertices.length === 3) {
      const [a, b, c] = vertices;
      const point = (i: number, j: number) => {
        if (j === 0) return edgePoint(a, b, i);
        if (i === 0) return edgePoint(a, c, j);
        if (i + j === segments) return edgePoint(b, c, j);
        const wa = 1 - (i + j) / segments;
        const wb = i / segments;
        const wc = j / segments;
        return internalPoint(
          `${i},${j}`,
          [0, 1, 2].map(
            axis =>
              mesh.vertices[a][axis] * wa +
              mesh.vertices[b][axis] * wb +
              mesh.vertices[c][axis] * wc,
          ) as ArrayVector3,
        );
      };
      const uvFor = (i: number, j: number): ArrayVector2 => {
        const wa = 1 - (i + j) / segments;
        const wb = i / segments;
        const wc = j / segments;
        return [0, 1].map(
          axis =>
            (face.uv[a]?.[axis] ?? 0) * wa +
            (face.uv[b]?.[axis] ?? 0) * wb +
            (face.uv[c]?.[axis] ?? 0) * wc,
        ) as ArrayVector2;
      };
      for (let i = 0; i < segments; i += 1) {
        for (let j = 0; j < segments - i; j += 1) {
          const first = point(i, j);
          const second = point(i + 1, j);
          const third = point(i, j + 1);
          polygons.push({
            vertices: [first, second, third],
            uv: {
              [first]: uvFor(i, j),
              [second]: uvFor(i + 1, j),
              [third]: uvFor(i, j + 1),
            },
          });
          if (i + j >= segments - 1) continue;
          const fourth = point(i + 1, j + 1);
          polygons.push({
            vertices: [second, fourth, third],
            uv: {
              [second]: uvFor(i + 1, j),
              [fourth]: uvFor(i + 1, j + 1),
              [third]: uvFor(i, j + 1),
            },
          });
        }
      }
    } else {
      const [a, b, c, d] = vertices;
      const point = (i: number, j: number) => {
        if (j === 0) return edgePoint(a, b, i);
        if (i === segments) return edgePoint(b, c, j);
        if (j === segments) return edgePoint(d, c, i);
        if (i === 0) return edgePoint(a, d, j);
        const top = interpolate(
          mesh.vertices[a],
          mesh.vertices[b],
          i / segments,
        );
        const bottom = interpolate(
          mesh.vertices[d],
          mesh.vertices[c],
          i / segments,
        );
        return internalPoint(
          `${i},${j}`,
          interpolate(top, bottom, j / segments),
        );
      };
      const uvFor = (i: number, j: number) => {
        const top = interpolateUv(face.uv[a], face.uv[b], i / segments);
        const bottom = interpolateUv(face.uv[d], face.uv[c], i / segments);
        return interpolateUv(top, bottom, j / segments);
      };
      for (let j = 0; j < segments; j += 1) {
        for (let i = 0; i < segments; i += 1) {
          const polygon = [
            point(i, j),
            point(i + 1, j),
            point(i + 1, j + 1),
            point(i, j + 1),
          ];
          polygons.push({
            vertices: polygon,
            uv: Object.fromEntries([
              [polygon[0], uvFor(i, j)],
              [polygon[1], uvFor(i + 1, j)],
              [polygon[2], uvFor(i + 1, j + 1)],
              [polygon[3], uvFor(i, j + 1)],
            ]),
          });
        }
      }
    }

    const [first, ...rest] = polygons;
    face.extend(first);
    resultFaceKeys.push(faceKey);
    for (const polygon of rest) {
      resultFaceKeys.push(
        ...mesh.addFaces(new MeshFace(mesh, face).extend(polygon)),
      );
    }
  }
  replaceArray(mesh.getSelectedFaces(true), resultFaceKeys);
  replaceArray(mesh.getSelectedVertices(true), createdVertices);
  return {createdVertices, resultFaceKeys};
}

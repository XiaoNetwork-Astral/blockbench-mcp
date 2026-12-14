/// <reference types="blockbench-types/generated/modeling/mesh/knife_tool" />
import {z} from 'zod';
import {defineTool, type ToolDefinition} from '@/lib/factories';
import {
  meshSchema,
  meshIdOptionalSchema,
  meshIdSchema,
  textureIdOptionalSchema,
  vec3,
  meshSelectionModeEnum,
  selectionActionEnum,
} from '@/lib/zodObjects';
import {STATUS_EXPERIMENTAL, STATUS_STABLE} from '@/lib/constants';
import {editSelection} from '@/lib/undoSafety';
import {
  assertFaceTextureAssignmentSupported,
  getMeshOrSelected,
  findMeshOrThrow,
  findTextureOrThrow,
  setBarItemValue,
} from '@/lib/util';
import {
  finishCreatedOutlinerEdit,
  resolveOutlinerParentOrThrow,
  rollbackCreatedOutlinerEdit,
} from '@/lib/modelSafety';
import {
  applySelectionAction,
  assertMeshVertexKeys,
  meshEdgeId,
  replaceArray,
  resolveMeshSelection,
  sameMeshEdge,
  uniqueKeys,
} from '@/lib/meshEditing';

import {
  editMeshGeometry,
  extrudeSelection,
  selectionSnapshot,
  subdivideFaces,
  updateMeshGeometry,
} from '@/src/blockbench/mesh';

type ThreeApi = typeof import('three');

function getThreeApi(): ThreeApi {
  return (globalThis as typeof globalThis & {THREE: ThreeApi}).THREE;
}

export const placeMeshParameters = z.object({
  elements: z.array(meshSchema).min(1).describe('Array of meshes to place.'),
  texture: textureIdOptionalSchema.describe(
    'Texture ID or name to apply to the mesh.',
  ),
  group: z
    .string()
    .min(1)
    .optional()
    .default('root')
    .describe(
      'Parent group/bone UUID or unique name. Defaults to the Outliner root.',
    ),
});

export const extrudeMeshParameters = z.object({
  mesh_id: meshIdOptionalSchema,
  distance: z.number().default(1).describe('Distance to extrude.'),
  mode: z
    .enum(['faces', 'edges', 'vertices'])
    .default('faces')
    .describe('What to extrude: faces, edges, or vertices.'),
});

export const subdivideMeshParameters = z.object({
  mesh_id: meshIdOptionalSchema,
  cuts: z
    .number()
    .min(1)
    .max(10)
    .default(1)
    .describe('Number of subdivision cuts to make.'),
});

export const createSphereParameters = z.object({
  elements: z
    .array(
      z.object({
        name: z.string().describe('Name of the sphere.'),
        position: vec3('Position of the sphere center.'),
        diameter: z
          .number()
          .min(1)
          .max(64)
          .default(16)
          .describe('Diameter of the sphere.'),
        sides: z
          .number()
          .min(3)
          .max(48)
          .default(12)
          .describe('Number of horizontal divisions (affects sphere quality).'),
        rotation: vec3()
          .optional()
          .default([0, 0, 0])
          .describe('Rotation of the sphere.'),
        align_edges: z
          .boolean()
          .optional()
          .default(true)
          .describe('Whether to align edges for better geometry.'),
      }),
    )
    .min(1)
    .describe('Array of spheres to create.'),
  texture: textureIdOptionalSchema.describe(
    'Texture ID or name to apply to the sphere.',
  ),
  group: z
    .string()
    .min(1)
    .optional()
    .default('root')
    .describe(
      'Parent group/bone UUID or unique name. Defaults to the Outliner root.',
    ),
});

export const selectMeshElementsParameters = z.object({
  mesh_id: meshIdSchema.describe(
    'ID or name of the mesh to select elements from.',
  ),
  mode: meshSelectionModeEnum.describe('Selection mode.'),
  elements: z
    .array(
      z.union([
        z.string().describe("Vertex key, edge as 'vkey1-vkey2', or face key"),
        z.number().describe('Index of the element'),
      ]),
    )
    .optional()
    .describe('Specific elements to select. If not provided, selects all.'),
  action: selectionActionEnum
    .default('select')
    .describe('Selection action: select (replace), add, remove, or toggle.'),
});

export const moveMeshVerticesParameters = z.object({
  mesh_id: meshIdOptionalSchema,
  offset: vec3('Offset to move vertices by [x, y, z].'),
  vertices: z
    .array(z.string())
    .optional()
    .describe(
      'Specific vertex keys to move. If not provided, moves all selected vertices.',
    ),
});

export const deleteMeshElementsParameters = z.object({
  mesh_id: meshIdOptionalSchema,
  mode: z
    .enum(['vertices', 'edges', 'faces'])
    .default('faces')
    .describe('What to delete: vertices, edges, or faces.'),
  keep_vertices: z
    .boolean()
    .default(false)
    .describe('When deleting faces/edges, whether to keep the vertices.'),
});

export const mergeMeshVerticesParameters = z.object({
  mesh_id: meshIdSchema,
  threshold: z
    .number()
    .min(0)
    .max(10)
    .default(0.1)
    .describe('Maximum distance between vertices to merge.'),
  selected_only: z
    .boolean()
    .default(true)
    .describe('Whether to only merge selected vertices.'),
});

export const createMeshFaceParameters = z.object({
  mesh_id: meshIdOptionalSchema,
  vertices: z
    .array(z.string())
    .min(3)
    .max(4)
    .describe('Vertex keys to create face from. Must be 3 or 4 vertices.'),
  texture: textureIdOptionalSchema.describe(
    'Texture ID or name to apply to the new face.',
  ),
});

export const createCylinderParameters = z.object({
  elements: z
    .array(
      z.object({
        name: z.string(),
        position: vec3(),
        height: z.number().min(1).max(64).default(16),
        diameter: z.number().min(1).max(64).default(16),
        sides: z.number().min(3).max(64).default(12),
        rotation: vec3().optional().default([0, 0, 0]),
        capped: z.boolean().optional().default(true),
      }),
    )
    .min(1),
  texture: textureIdOptionalSchema,
  group: z
    .string()
    .min(1)
    .optional()
    .default('root')
    .describe(
      'Parent group/bone UUID or unique name. Defaults to the Outliner root.',
    ),
});

export const createPyramidParameters = z.object({
  elements: z
    .array(
      z.object({
        name: z.string().min(1),
        base_center: vec3('Center of the polygon base in model coordinates.'),
        apex: vec3('Apex position in model coordinates.'),
        radius: z.number().positive().max(64).default(4),
        sides: z
          .number()
          .int()
          .min(3)
          .max(32)
          .default(4)
          .describe(
            '3 creates a tetrahedron-like pyramid; larger values create a low-poly cone.',
          ),
        base_rotation: z.number().finite().optional().default(0),
        capped: z.boolean().optional().default(true),
      }),
    )
    .min(1),
  texture: textureIdOptionalSchema,
  group: z
    .string()
    .min(1)
    .optional()
    .default('root')
    .describe(
      'Parent group/bone UUID or unique name. Defaults to the Outliner root.',
    ),
});

export const knifeToolParameters = z.object({
  mesh_id: meshIdSchema.describe('ID or name of the mesh to cut.'),
  points: z
    .array(
      z.object({
        position: vec3('3D position of the cut point.'),
        face: z
          .string()
          .min(1)
          .describe('Existing face key containing this mesh-local cut point.'),
      }),
    )
    .min(2)
    .describe('Points defining the cut path.'),
});

export const meshTools: ToolDefinition[] = [
  defineTool({
    name: 'place_mesh',
    description:
      'Places one or more meshes at the Outliner root unless a parent group or bone is supplied.',
    annotations: {
      title: 'Place Mesh',
      destructiveHint: true,
    },
    parameters: placeMeshParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({elements, texture, group}) {
      const projectTexture = texture
        ? findTextureOrThrow(texture)
        : Texture.getDefault();
      if (projectTexture) assertFaceTextureAssignmentSupported(projectTexture);
      const outlinerParent = resolveOutlinerParentOrThrow(group, 'mesh');
      const meshes: Mesh[] = [];
      const created: Array<{
        mesh: {
          uuid: string;
          name: string;
        };
        vertices: Array<{
          input_index: number;
          key: string;
          position: ArrayVector3;
        }>;
        faces: Array<{
          key: string;
          vertices: string[];
        }>;
      }> = [];
      Undo.initEdit({
        elements: [],
        groups: [],
        outliner: true,
        collections: [],
      });
      try {
        for (const element of elements) {
          const mesh = new Mesh({
            name: element.name,
            vertices: {},
            origin: element.position as ArrayVector3,
            rotation: element.rotation as ArrayVector3,
          }).init();
          meshes.push(mesh);
          const vertexRecords = element.vertices.map((vertex, inputIndex) => {
            const position = vertex.map(
              (value, axis) => value * element.scale[axis],
            ) as ArrayVector3;
            const [key] = mesh.addVertices(position);
            return {
              input_index: inputIndex,
              key,
              position: [...position] as ArrayVector3,
            };
          });
          mesh.addTo(outlinerParent);
          if (projectTexture) mesh.applyTexture(projectTexture);
          created.push({
            mesh: {uuid: mesh.uuid, name: mesh.name},
            vertices: vertexRecords,
            faces: Object.entries(mesh.faces).map(([key, face]) => ({
              key,
              vertices: [...face.vertices],
            })),
          });
        }
      } catch (error) {
        rollbackCreatedOutlinerEdit(meshes);
        throw error;
      }
      finishCreatedOutlinerEdit('Agent placed meshes', meshes);
      Canvas.updateAll();
      return JSON.stringify({created}, null, 2);
    },
  }),

  defineTool({
    name: 'extrude_mesh',
    description: 'Extrudes selected faces or edges of a mesh.',
    annotations: {
      title: 'Extrude Mesh',
      destructiveHint: true,
    },
    parameters: extrudeMeshParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({mesh_id, distance, mode}) {
      const mesh = getMeshOrSelected(mesh_id);
      if (distance === 0)
        throw new Error('Extrusion distance must be non-zero.');
      const result = editMeshGeometry(mesh, 'Extrude mesh selection', () =>
        extrudeSelection(mesh, mode, distance),
      );
      return JSON.stringify(
        {
          mesh: {uuid: mesh.uuid, name: mesh.name},
          mode,
          distance,
          added_vertices: result.newVertexKeys,
          added_faces: result.newFaceKeys,
          moved_faces: result.selectedFaces,
        },
        null,
        2,
      );
    },
  }),

  defineTool({
    name: 'subdivide_mesh',
    description: 'Subdivides selected faces of a mesh to create more geometry.',
    annotations: {
      title: 'Subdivide Mesh',
      destructiveHint: true,
    },
    parameters: subdivideMeshParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({mesh_id, cuts}) {
      const mesh = getMeshOrSelected(mesh_id);
      const selectedFaces = [...mesh.getSelectedFaces()];
      const result = editMeshGeometry(mesh, 'Subdivide mesh faces', () =>
        subdivideFaces(mesh, selectedFaces, cuts),
      );
      return JSON.stringify(
        {
          mesh: {uuid: mesh.uuid, name: mesh.name},
          cuts,
          source_faces: selectedFaces,
          result_faces: result.resultFaceKeys,
          added_vertices: result.createdVertices,
        },
        null,
        2,
      );
    },
  }),

  defineTool({
    name: 'create_sphere',
    description:
      'Creates one or more sphere meshes at the Outliner root unless a parent is supplied. The spheres use vertices and faces generated from spherical coordinates.',
    annotations: {
      title: 'Create Sphere',
      destructiveHint: true,
    },
    parameters: createSphereParameters,
    status: STATUS_STABLE,
    async execute({elements, texture, group}) {
      const projectTexture = texture
        ? findTextureOrThrow(texture)
        : Texture.getDefault();
      if (projectTexture) assertFaceTextureAssignmentSupported(projectTexture);
      const outlinerParent = resolveOutlinerParentOrThrow(group, 'mesh');
      const spheres: Mesh[] = [];
      Undo.initEdit({
        elements: [],
        groups: [],
        outliner: true,
        collections: [],
      });
      try {
        for (const element of elements) {
          const mesh = new Mesh({
            name: element.name,
            vertices: {},
            origin: element.position as [number, number, number],
            rotation: (element.rotation || [0, 0, 0]) as [
              number,
              number,
              number,
            ],
          }).init();
          spheres.push(mesh);
          // Create sphere vertices using spherical coordinates
          const radius = element.diameter / 2;
          const sides = Math.round(element.sides / 2) * 2; // Ensure even number for symmetry
          // Add top and bottom vertices
          const [bottom] = mesh.addVertices([0, -radius, 0]);
          const [top] = mesh.addVertices([0, radius, 0]);
          const rings: string[][] = [];
          const off_ang = element.align_edges ? 0.5 : 0;
          // Create rings of vertices
          for (let i = 0; i < element.sides; i++) {
            const circle_x = Math.sin(
              ((i + off_ang) / element.sides) * Math.PI * 2,
            );
            const circle_z = Math.cos(
              ((i + off_ang) / element.sides) * Math.PI * 2,
            );
            const vertices: string[] = [];
            for (let j = 1; j < sides / 2; j++) {
              const slice_x = Math.sin((j / sides) * Math.PI * 2) * radius;
              const x = circle_x * slice_x;
              const y = Math.cos((j / sides) * Math.PI * 2) * radius;
              const z = circle_z * slice_x;
              vertices.push(...mesh.addVertices([x, y, z]));
            }
            rings.push(vertices);
          }
          // Create faces
          for (let i = 0; i < element.sides; i++) {
            const this_ring = rings[i];
            const next_ring = rings[i + 1] || rings[0];
            for (let j = 0; j < sides / 2; j++) {
              if (j == 0) {
                // Connect to top vertex
                mesh.addFaces(
                  new MeshFace(mesh, {
                    vertices: [this_ring[j], next_ring[j], top],
                    uv: {},
                  }),
                );
                continue;
              }
              if (!this_ring[j]) {
                // Connect to bottom vertex
                mesh.addFaces(
                  new MeshFace(mesh, {
                    vertices: [next_ring[j - 1], this_ring[j - 1], bottom],
                    uv: {},
                  }),
                );
                continue;
              }
              // Connect ring segments
              mesh.addFaces(
                new MeshFace(mesh, {
                  vertices: [
                    this_ring[j],
                    next_ring[j],
                    this_ring[j - 1],
                    next_ring[j - 1],
                  ],
                  uv: {},
                }),
              );
            }
          }
          mesh.addTo(outlinerParent);
          if (projectTexture) {
            mesh.applyTexture(projectTexture);
          }
        }
      } catch (error) {
        rollbackCreatedOutlinerEdit(spheres);
        throw error;
      }
      finishCreatedOutlinerEdit('Agent created spheres', spheres);
      Canvas.updateAll();
      return JSON.stringify(
        spheres.map(
          sphere => `Added sphere ${sphere.name} with ID ${sphere.uuid}`,
        ),
      );
    },
  }),

  defineTool({
    name: 'select_mesh_elements',
    description:
      'Selects vertices, edges, or faces of a mesh for manipulation.',
    annotations: {
      title: 'Select Mesh Elements',
      destructiveHint: true,
    },
    parameters: selectMeshElementsParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({mesh_id, mode, elements, action}) {
      const mesh = findMeshOrThrow(mesh_id);
      const requested = resolveMeshSelection(mesh, mode, elements);
      editSelection('Select mesh elements', () => {
        mesh.select();
        // Changing the mode may replace Project.mesh_selection, so obtain its
        // mutable arrays only after the target and mode are current.
        setBarItemValue('selection_mode', mode);
        const vertices = mesh.getSelectedVertices(true);
        const edges = mesh.getSelectedEdges(true);
        const faces = mesh.getSelectedFaces(true);
        if (mode === 'vertex') {
          replaceArray(
            vertices,
            applySelectionAction(vertices, requested.vertices, action),
          );
          replaceArray(edges, []);
          replaceArray(faces, []);
        } else if (mode === 'edge') {
          const nextEdges = applySelectionAction(
            edges,
            requested.edges,
            action,
            meshEdgeId,
          );
          replaceArray(edges, nextEdges);
          replaceArray(faces, []);
          replaceArray(vertices, uniqueKeys(nextEdges.flat()));
        } else {
          const nextFaces = applySelectionAction(
            faces,
            requested.faces,
            action,
          );
          replaceArray(faces, nextFaces);
          replaceArray(edges, []);
          replaceArray(
            vertices,
            uniqueKeys(nextFaces.flatMap(key => mesh.faces[key].vertices)),
          );
        }
        Canvas.updateView({elements: [mesh], selection: true});
      });
      const selected = selectionSnapshot(mesh);
      return JSON.stringify(
        {
          mesh: {uuid: mesh.uuid, name: mesh.name},
          mode,
          selected: {
            vertex_keys: selected.vertices,
            edges: selected.edges,
            face_keys: selected.faces,
            counts: {
              vertices: selected.vertices.length,
              edges: selected.edges.length,
              faces: selected.faces.length,
            },
          },
        },
        null,
        2,
      );
    },
  }),

  defineTool({
    name: 'move_mesh_vertices',
    description: 'Moves selected vertices of a mesh by the specified offset.',
    annotations: {
      title: 'Move Mesh Vertices',
      destructiveHint: true,
    },
    parameters: moveMeshVerticesParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({mesh_id, offset, vertices}) {
      const mesh = getMeshOrSelected(mesh_id);
      if (offset.every(value => value === 0))
        throw new Error('Vertex movement offset must be non-zero.');
      const verticesToMove = uniqueKeys(vertices ?? mesh.getSelectedVertices());
      assertMeshVertexKeys(mesh.vertices, verticesToMove);
      Undo.initEdit({elements: [mesh]});
      for (const key of verticesToMove) {
        mesh.vertices[key][0] += offset[0];
        mesh.vertices[key][1] += offset[1];
        mesh.vertices[key][2] += offset[2];
      }
      Undo.finishEdit('Move mesh vertices');
      updateMeshGeometry(mesh);
      return JSON.stringify(
        {
          mesh: {uuid: mesh.uuid, name: mesh.name},
          moved_vertex_keys: verticesToMove,
          count: verticesToMove.length,
          offset,
        },
        null,
        2,
      );
    },
  }),

  defineTool({
    name: 'delete_mesh_elements',
    description: 'Deletes selected vertices, edges, or faces from a mesh.',
    annotations: {
      title: 'Delete Mesh Elements',
      destructiveHint: true,
    },
    parameters: deleteMeshElementsParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({mesh_id, mode, keep_vertices}) {
      const mesh = getMeshOrSelected(mesh_id);
      const selected = selectionSnapshot(mesh);
      if (mode === 'faces' && !selected.faces.length)
        throw new Error('Select at least one mesh face to delete.');
      if (mode === 'edges' && !selected.edges.length)
        throw new Error('Select at least one mesh edge to delete.');
      if (mode === 'vertices' && !selected.vertices.length)
        throw new Error('Select at least one mesh vertex to delete.');
      const before = {
        vertices: Object.keys(mesh.vertices).length,
        faces: Object.keys(mesh.faces).length,
      };
      const deletedFaceKeys: string[] = [];
      const deletedVertexKeys: string[] = [];
      editMeshGeometry(mesh, 'Delete mesh elements', () => {
        if (mode === 'faces') {
          for (const key of selected.faces) {
            if (!mesh.faces[key])
              throw new Error(
                `Selected mesh face key "${key}" no longer exists.`,
              );
            delete mesh.faces[key];
            deletedFaceKeys.push(key);
          }
        } else if (mode === 'edges') {
          for (const [key, face] of Object.entries(mesh.faces)) {
            if (
              face
                .getEdges()
                .some(edge =>
                  selected.edges.some(selectedEdge =>
                    sameMeshEdge(edge, selectedEdge),
                  ),
                )
            ) {
              delete mesh.faces[key];
              deletedFaceKeys.push(key);
            }
          }
        } else {
          assertMeshVertexKeys(mesh.vertices, selected.vertices);
          const selectedSet = new Set(selected.vertices);
          for (const [key, face] of Object.entries(mesh.faces)) {
            const remaining = face.vertices.filter(
              vertexKey => !selectedSet.has(vertexKey),
            );
            if (remaining.length < 2) {
              delete mesh.faces[key];
              deletedFaceKeys.push(key);
              continue;
            }
            for (const vertexKey of selected.vertices)
              delete face.uv[vertexKey];
            face.vertices = remaining;
          }
          for (const key of selected.vertices) {
            delete mesh.vertices[key];
            deletedVertexKeys.push(key);
          }
        }
        if (mode !== 'vertices' && !keep_vertices) {
          const used = new Set(
            Object.values(mesh.faces).flatMap(face => face.vertices),
          );
          for (const key of Object.keys(mesh.vertices)) {
            if (used.has(key)) continue;
            delete mesh.vertices[key];
            deletedVertexKeys.push(key);
          }
        }
        replaceArray(mesh.getSelectedFaces(true), []);
        replaceArray(mesh.getSelectedEdges(true), []);
        replaceArray(mesh.getSelectedVertices(true), []);
      });
      return JSON.stringify(
        {
          mesh: {uuid: mesh.uuid, name: mesh.name},
          mode,
          keep_vertices,
          deleted_face_keys: deletedFaceKeys,
          deleted_vertex_keys: deletedVertexKeys,
          before,
          after: {
            vertices: Object.keys(mesh.vertices).length,
            faces: Object.keys(mesh.faces).length,
          },
        },
        null,
        2,
      );
    },
  }),

  defineTool({
    name: 'merge_mesh_vertices',
    description:
      'Merges vertices that are within a specified distance of each other.',
    annotations: {
      title: 'Merge Mesh Vertices',
      destructiveHint: true,
    },
    parameters: mergeMeshVerticesParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({mesh_id, threshold, selected_only}) {
      const mesh = findMeshOrThrow(mesh_id);
      const verticesToCheck = selected_only
        ? [...mesh.getSelectedVertices()]
        : Object.keys(mesh.vertices);
      assertMeshVertexKeys(mesh.vertices, verticesToCheck, 2);
      const mergeMap: Record<string, string> = {};
      for (let i = 0; i < verticesToCheck.length; i++) {
        const vkey1 = verticesToCheck[i];
        if (mergeMap[vkey1]) continue;
        for (let j = i + 1; j < verticesToCheck.length; j++) {
          const vkey2 = verticesToCheck[j];
          if (mergeMap[vkey2]) continue;
          const v1 = mesh.vertices[vkey1];
          const v2 = mesh.vertices[vkey2];
          const distance = Math.sqrt(
            (v1[0] - v2[0]) ** 2 + (v1[1] - v2[1]) ** 2 + (v1[2] - v2[2]) ** 2,
          );
          if (distance <= threshold) {
            mergeMap[vkey2] = vkey1;
          }
        }
      }
      const merges = Object.entries(mergeMap);
      if (!merges.length) {
        throw new Error(
          `No mesh vertices are within the merge threshold ${threshold}.`,
        );
      }
      const deletedFaces: string[] = [];
      editMeshGeometry(mesh, 'Merge mesh vertices', () => {
        Object.entries(mergeMap).forEach(([oldKey, newKey]) => {
          for (const fkey in mesh.faces) {
            const face = mesh.faces[fkey];
            if (!face.vertices.includes(oldKey)) continue;
            face.uv[newKey] = face.uv[oldKey] || face.uv[newKey] || [0, 0];
            delete face.uv[oldKey];
            const replaced = face.vertices.map(key =>
              key === oldKey ? newKey : key,
            );
            face.vertices = replaced.filter(
              (key, index) => replaced.indexOf(key) === index,
            );
            if (face.vertices.length < 2) {
              delete mesh.faces[fkey];
              deletedFaces.push(fkey);
            }
          }
          delete mesh.vertices[oldKey];
        });
        replaceArray(
          mesh.getSelectedVertices(true),
          uniqueKeys(
            verticesToCheck
              .map(key => mergeMap[key] ?? key)
              .filter(key => key in mesh.vertices),
          ),
        );
      });
      return JSON.stringify(
        {
          mesh: {uuid: mesh.uuid, name: mesh.name},
          merged: merges.map(([removed, retained]) => ({removed, retained})),
          merged_count: merges.length,
          deleted_degenerate_face_keys: deletedFaces,
        },
        null,
        2,
      );
    },
  }),

  defineTool({
    name: 'create_mesh_face',
    description: 'Creates a new face from selected vertices.',
    annotations: {
      title: 'Create Mesh Face',
      destructiveHint: true,
    },
    parameters: createMeshFaceParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({mesh_id, vertices, texture}) {
      const mesh = getMeshOrSelected(mesh_id);
      if (new Set(vertices).size !== vertices.length) {
        throw new Error('A mesh face requires distinct vertex keys.');
      }
      assertMeshVertexKeys(mesh.vertices, vertices, 3);
      const faceTexture = texture ? findTextureOrThrow(texture) : null;
      if (faceTexture) assertFaceTextureAssignmentSupported(faceTexture);
      Undo.initEdit({elements: [mesh]});
      const face = new MeshFace(mesh, {
        vertices,
        texture: faceTexture?.uuid,
      });
      const [faceKey] = mesh.addFaces(face);
      UVEditor.setAutoSize(null, true, [faceKey]);
      Undo.finishEdit('Create mesh face');
      updateMeshGeometry(mesh);
      return JSON.stringify(
        {
          mesh: {uuid: mesh.uuid, name: mesh.name},
          face: {key: faceKey, vertices: [...vertices]},
        },
        null,
        2,
      );
    },
  }),

  defineTool({
    name: 'create_cylinder',
    description:
      'Creates one or more cylinder meshes with optional end caps at the Outliner root unless a parent is supplied.',
    annotations: {title: 'Create Cylinder', destructiveHint: true},
    parameters: createCylinderParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({elements, texture, group}) {
      const projectTexture = texture
        ? findTextureOrThrow(texture)
        : Texture.getDefault();
      if (projectTexture) assertFaceTextureAssignmentSupported(projectTexture);
      const outlinerParent = resolveOutlinerParentOrThrow(group, 'mesh');
      const cylinders: Mesh[] = [];
      Undo.initEdit({
        elements: [],
        groups: [],
        outliner: true,
        collections: [],
      });
      try {
        for (const element of elements) {
          const mesh = new Mesh({
            name: element.name,
            vertices: {},
            origin: element.position as [number, number, number],
            rotation: (element.rotation || [0, 0, 0]) as [
              number,
              number,
              number,
            ],
          }).init();
          cylinders.push(mesh);
          const radius = element.diameter / 2;
          const height = element.height;
          const sides = Math.round(element.sides);
          // centres for the caps
          const topCenter = mesh.addVertices([0, height / 2, 0])[0];
          const bottomCenter = mesh.addVertices([0, -height / 2, 0])[0];
          const topRing: string[] = [];
          const bottomRing: string[] = [];
          for (let i = 0; i < sides; i++) {
            const ang = (i / sides) * Math.PI * 2;
            const x = Math.cos(ang) * radius;
            const z = Math.sin(ang) * radius;
            topRing.push(mesh.addVertices([x, height / 2, z])[0]);
            bottomRing.push(mesh.addVertices([x, -height / 2, z])[0]);
          }
          for (let i = 0; i < sides; i++) {
            const next = (i + 1) % sides;
            // side face
            mesh.addFaces(
              new MeshFace(mesh, {
                vertices: [
                  bottomRing[i],
                  bottomRing[next],
                  topRing[next],
                  topRing[i],
                ],
                uv: {},
              }),
            );
            if (element.capped) {
              // top cap (triangle fan)
              mesh.addFaces(
                new MeshFace(mesh, {
                  vertices: [topRing[i], topRing[next], topCenter],
                  uv: {},
                }),
              );
              // bottom cap
              mesh.addFaces(
                new MeshFace(mesh, {
                  vertices: [bottomRing[next], bottomRing[i], bottomCenter],
                  uv: {},
                }),
              );
            }
          }
          mesh.addTo(outlinerParent);
          if (projectTexture) mesh.applyTexture(projectTexture);
        }
      } catch (error) {
        rollbackCreatedOutlinerEdit(cylinders);
        throw error;
      }
      finishCreatedOutlinerEdit('Agent created cylinders', cylinders);
      Canvas.updateAll();
      return JSON.stringify(
        cylinders.map(c => `Added cylinder ${c.name} (ID ${c.uuid})`),
      );
    },
  }),

  defineTool({
    name: 'knife_tool',
    description: 'Uses the knife tool to cut custom edges into mesh faces.',
    annotations: {
      title: 'Knife Tool',
      destructiveHint: true,
    },
    parameters: knifeToolParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({mesh_id, points}) {
      const mesh = findMeshOrThrow(mesh_id);
      for (const [index, point] of points.entries()) {
        if (!mesh.faces[point.face]) {
          throw new Error(
            `Knife point ${index} references missing mesh face key "${point.face}".`,
          );
        }
      }
      const before = {
        vertices: Object.keys(mesh.vertices).length,
        faces: Object.keys(mesh.faces).length,
      };
      // KnifeToolContext is Blockbench's geometry algorithm. It owns its Undo
      // edit and temporary preview lifecycle, so the MCP wrapper must not nest one.
      const knifeContext = new KnifeToolContext(mesh);
      const THREE_API = getThreeApi();
      points.forEach(point => {
        knifeContext.points.push({
          position: new THREE_API.Vector3(...point.position),
          fkey: point.face,
          type: 'face',
        });
      });
      try {
        knifeContext.apply();
      } catch (error) {
        knifeContext.remove?.();
        throw error;
      }
      const after = {
        vertices: Object.keys(mesh.vertices).length,
        faces: Object.keys(mesh.faces).length,
      };
      if (after.vertices === before.vertices && after.faces === before.faces) {
        throw new Error('The supplied knife path did not split any mesh face.');
      }
      return JSON.stringify(
        {
          mesh: {uuid: mesh.uuid, name: mesh.name},
          points: points.length,
          before,
          after,
          added_vertices: after.vertices - before.vertices,
          added_faces: after.faces - before.faces,
        },
        null,
        2,
      );
    },
  }),

  defineTool({
    name: 'create_pyramid',
    description:
      'Creates sealed low-poly pyramids or cones from a polygon base and apex; sides=3 gives a tetrahedron-like primitive.',
    annotations: {title: 'Create Pyramid', destructiveHint: true},
    parameters: createPyramidParameters,
    status: STATUS_STABLE,
    async execute({elements, texture, group}) {
      const projectTexture = texture
        ? findTextureOrThrow(texture)
        : Texture.getDefault();
      if (projectTexture) assertFaceTextureAssignmentSupported(projectTexture);
      const outlinerParent = resolveOutlinerParentOrThrow(group, 'mesh');
      const meshes: Mesh[] = [];
      Undo.initEdit({
        elements: [],
        groups: [],
        outliner: true,
        collections: [],
      });
      const THREE_API = getThreeApi();
      try {
        for (const element of elements) {
          const baseCenter = new THREE_API.Vector3(...element.base_center);
          const axis = new THREE_API.Vector3(...element.apex).sub(baseCenter);
          if (axis.lengthSq() < 1e-10) {
            throw new Error(
              `Pyramid "${element.name}" needs distinct base_center and apex positions.`,
            );
          }
          const axisDirection = axis.clone().normalize();
          const reference =
            Math.abs(axisDirection.y) < 0.9
              ? new THREE_API.Vector3(0, 1, 0)
              : new THREE_API.Vector3(1, 0, 0);
          const basisU = new THREE_API.Vector3()
            .crossVectors(axisDirection, reference)
            .normalize();
          const basisV = new THREE_API.Vector3()
            .crossVectors(axisDirection, basisU)
            .normalize();
          const rotation = THREE_API.MathUtils.degToRad(element.base_rotation);
          const mesh = new Mesh({
            name: element.name,
            vertices: {},
            origin: element.base_center as [number, number, number],
          }).init();
          meshes.push(mesh);
          const [apex] = mesh.addVertices(axis.toArray() as ArrayVector3);
          const baseVertices: string[] = [];
          for (let index = 0; index < element.sides; index++) {
            const angle = rotation + (index / element.sides) * Math.PI * 2;
            const point = basisU
              .clone()
              .multiplyScalar(Math.cos(angle) * element.radius)
              .addScaledVector(basisV, Math.sin(angle) * element.radius);
            baseVertices.push(
              mesh.addVertices(point.toArray() as ArrayVector3)[0],
            );
          }
          for (let index = 0; index < element.sides; index++) {
            const next = (index + 1) % element.sides;
            mesh.addFaces(
              new MeshFace(mesh, {
                vertices: [baseVertices[index], baseVertices[next], apex],
                uv: {},
              }),
            );
          }
          if (element.capped) {
            const [center] = mesh.addVertices([0, 0, 0]);
            for (let index = 0; index < element.sides; index++) {
              const next = (index + 1) % element.sides;
              mesh.addFaces(
                new MeshFace(mesh, {
                  vertices: [baseVertices[next], baseVertices[index], center],
                  uv: {},
                }),
              );
            }
          }
          mesh.addTo(outlinerParent);
          if (projectTexture) mesh.applyTexture(projectTexture);
          mesh.preview_controller.updateGeometry(mesh);
          mesh.preview_controller.updateUV(mesh);
        }
      } catch (error) {
        rollbackCreatedOutlinerEdit(meshes);
        throw error;
      }
      finishCreatedOutlinerEdit('Agent created pyramids', meshes);
      Canvas.updateAll();
      return JSON.stringify(
        meshes.map(mesh => ({
          name: mesh.name,
          uuid: mesh.uuid,
        })),
      );
    },
  }),
];

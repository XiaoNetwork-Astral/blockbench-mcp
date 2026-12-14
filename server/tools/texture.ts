import {z} from 'zod';
import {defineTool, type ToolDefinition} from '@/lib/factories';
import {
  getProjectTextures,
  assertFaceTextureAssignmentSupported,
  imageContent,
  findElementOrThrow,
  findTextureOrThrow,
  findTextureGroupOrThrow,
} from '@/lib/util';
import {STATUS_EXPERIMENTAL, STATUS_STABLE} from '@/lib/constants';
import {assertProjectMayBeMutated} from '@/lib/projectAccess';
import {requireIdleUndo} from '@/lib/undoSafety';
import {auditManager} from '@/lib/audit';
import {getVisibleProject} from '@/src/blockbench/projects';
import {
  materialTools,
  type TextureGroupUndoAspects,
} from '@/server/tools/materials';
import {applyTextureCreationSettings} from '@/lib/toolFixes';
import {assignTexturesToGroup} from '@/lib/materialConfig';
import {
  applyTextureToResolvedFaces,
  type FaceTextureElementTarget,
} from '@/lib/faceTextures';
import {prepareTextureForMutation} from '@/lib/textureSafety';
import {
  colorSchema,
  elementIdSchema,
  textureIdSchema,
  textureIdOptionalSchema,
  pbrChannelEnum,
  renderModeEnum,
  renderSidesEnum,
} from '@/lib/zodObjects';

declare const tinycolor: typeof import('tinycolor2');

export const createTextureParameters = z
  .object({
    name: z.string(),
    width: z
      .number()
      .int()
      .min(16)
      .max(4096)
      .optional()
      .describe(
        'Explicit output width. Omit with data to preserve the source image width.',
      ),
    height: z
      .number()
      .int()
      .min(16)
      .max(4096)
      .optional()
      .describe(
        'Explicit output height. Omit with data to preserve the source image height.',
      ),
    data: z.string().optional().describe('Path to the image file or data URL.'),
    group: z.string().optional(),
    fill_color: colorSchema
      .optional()
      .describe('Canvas fill color as RGBA, hex, or a color name.'),
    layer_name: z
      .string()
      .optional()
      .describe(
        'Optional name for the initial layer. Omit to create a flat texture.',
      ),
    pbr_channel: pbrChannelEnum
      .optional()
      .describe(
        'PBR channel to use for the texture. Color, normal, height, or Metalness/Emissive/Roughness (MER) map.',
      ),
    render_mode: renderModeEnum
      .optional()
      .default('default')
      .describe(
        'Render mode for the texture. Default, emissive, additive, or layered.',
      ),
    render_sides: renderSidesEnum
      .optional()
      .default('auto')
      .describe('Render sides for the texture. Auto, front, or double.'),
  })
  .refine(params => !(params.data && params.fill_color), {
    message: "The 'data' and 'fill_color' properties cannot both be defined.",
    path: ['data', 'fill_color'],
  })
  .refine(
    ({width, height}) => (width === undefined) === (height === undefined),
    {
      message: "The 'width' and 'height' properties must be provided together.",
      path: ['width', 'height'],
    },
  )
  .refine(({pbr_channel, group}) => (pbr_channel && group) || !pbr_channel, {
    message: "The 'group' property is required when 'pbr_channel' is set.",
    path: ['group', 'pbr_channel'],
  });

export const applyTextureParameters = z.object({
  id: elementIdSchema.describe(
    'ID or name of the element to apply the texture to.',
  ),
  texture: textureIdSchema.describe('ID or name of the texture to apply.'),
  applyTo: z
    .enum(['all', 'blank', 'none'])
    .describe(
      'Face scope: all faces, only blank/unresolved faces, or (none) the currently selected faces of per-face UV elements. Box UV elements always apply as a whole.',
    )
    .optional()
    .default('blank'),
});

export const removeTextureParameters = z
  .object({
    texture: textureIdSchema.describe(
      'ID, UUID, or unique name of the texture to remove.',
    ),
    replacement: textureIdSchema
      .optional()
      .describe(
        'Optional replacement texture. Every face/group reference is changed atomically before removal.',
      ),
    clear_references: z
      .boolean()
      .optional()
      .default(false)
      .describe(
        'Explicitly clear all face/group references when no replacement is supplied. Referenced textures are otherwise refused.',
      ),
  })
  .refine(
    ({replacement, clear_references}) => !(replacement && clear_references),
    {
      message: 'Use either replacement or clear_references, not both.',
      path: ['replacement', 'clear_references'],
    },
  );

export const addTextureGroupParameters = z.object({
  name: z.string(),
  textures: z
    .array(z.string())
    .optional()
    .describe('Array of texture IDs or names to add to the group.'),
  is_material: z
    .boolean()
    .optional()
    .default(true)
    .describe('Whether the texture group is a PBR material or not.'),
});

export const listTexturesParameters = z.object({});

export const getTextureParameters = z.object({
  texture: textureIdOptionalSchema,
});

const TEXTURE_LOAD_TIMEOUT_MS = 15_000;

function waitForTextureImage(
  texture: Texture & {keep_size?: boolean},
  startLoading: () => void,
  sourceDescription: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      finish(new Error(`Timed out while loading ${sourceDescription}.`));
    }, TEXTURE_LOAD_TIMEOUT_MS);

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      texture.img.removeEventListener('load', onLoad);
      texture.img.removeEventListener('error', onError);
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const onLoad = () => {
      if (!texture.img.naturalWidth || !texture.img.naturalHeight) {
        finish(
          new Error(`${sourceDescription} did not contain a usable image.`),
        );
        return;
      }
      finish();
    };
    const onError = () => {
      finish(new Error(`Could not load ${sourceDescription}.`));
    };

    texture.img.addEventListener('load', onLoad);
    texture.img.addEventListener('error', onError);
    try {
      texture.keep_size = true;
      startLoading();
    } catch (error) {
      finish(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

async function loadTextureImage(
  texture: Texture,
  startLoading: () => void,
  sourceDescription: string,
): Promise<void> {
  try {
    await waitForTextureImage(texture, startLoading, sourceDescription);
  } finally {
    texture.stopWatcher();
  }
}

function assertTextureCreationContext(
  project: ModelProject | null,
  textureGroup: TextureGroup | undefined,
): asserts project is ModelProject {
  if (!project || getVisibleProject() !== project) {
    throw new Error(
      'The visible Blockbench tab changed while creating the texture. ' +
        'No changes were made; call the tool again for the tab that is visible now.',
    );
  }
  assertProjectMayBeMutated(project, 'create_texture');
  if (textureGroup && !project.texture_groups.includes(textureGroup)) {
    throw new Error(
      'The target texture group is no longer available in the visible project.',
    );
  }
}

function createSizedTextureDataUrl(
  width: number,
  height: number,
  draw?: (ctx: CanvasRenderingContext2D) => void,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Blockbench could not create a 2D texture canvas.');
  ctx.imageSmoothingEnabled = false;
  draw?.(ctx);
  return canvas.toDataURL('image/png', 1);
}

async function resizeTextureSource(
  texture: Texture,
  width: number,
  height: number,
): Promise<void> {
  if (texture.width === width && texture.height === height) return;
  const resizedSource = createSizedTextureDataUrl(width, height, ctx => {
    ctx.drawImage(texture.canvas, 0, 0, width, height);
  });
  await loadTextureImage(
    texture,
    () => texture.fromDataURL(resizedSource),
    `resized ${width}×${height} texture`,
  );
}

export const textureTools: ToolDefinition[] = [
  defineTool({
    name: 'create_texture',
    description: 'Creates a new texture with the given name and size.',
    annotations: {
      title: 'Create Texture',
      destructiveHint: true,
      openWorldHint: true,
    },
    parameters: createTextureParameters,
    status: STATUS_EXPERIMENTAL,
    async execute(
      {
        name,
        width,
        height,
        data,
        pbr_channel,
        fill_color,
        group,
        layer_name,
        render_mode,
        render_sides,
      },
      context,
    ) {
      const project = context.project;
      const textureGroup = group ? findTextureGroupOrThrow(group) : undefined;
      const resolvedGroup = textureGroup?.uuid;
      const initialWidth = width ?? 16;
      const initialHeight = height ?? 16;
      const texture = new Texture({
        name,
        width: initialWidth,
        height: initialHeight,
        group: resolvedGroup,
        pbr_channel,
        render_mode,
        render_sides,
        internal: true,
      });
      if (data) {
        if (data.startsWith('data:image/')) {
          await loadTextureImage(
            texture,
            () => texture.fromDataURL(data),
            'the supplied data URL',
          );
        } else {
          const localPath = data.replace(/^file:\/\/\/?/, '');
          await loadTextureImage(
            texture,
            () => {
              texture.fromFile({
                name: localPath.split(/[/\\]/).pop() || localPath,
                path: localPath,
              });
            },
            `texture file "${localPath}"`,
          );
        }
        if (width !== undefined && height !== undefined) {
          await resizeTextureSource(texture, width, height);
        }
      } else {
        const source = createSizedTextureDataUrl(
          initialWidth,
          initialHeight,
          ctx => {
            if (!fill_color) return;
            const color = Array.isArray(fill_color)
              ? tinycolor({
                  r: fill_color[0],
                  g: fill_color[1],
                  b: fill_color[2],
                  a: fill_color[3] / 255,
                })
              : tinycolor(fill_color);
            ctx.fillStyle = color.toRgbString();
            ctx.fillRect(0, 0, initialWidth, initialHeight);
          },
        );
        await loadTextureImage(
          texture,
          () => texture.fromDataURL(source),
          `${initialWidth}×${initialHeight} texture canvas`,
        );
      }
      assertTextureCreationContext(project, textureGroup);
      const finalWidth = width ?? texture.width;
      const finalHeight = height ?? texture.height;
      if (!finalWidth || !finalHeight) {
        throw new Error(
          `Texture "${name}" did not expose valid source dimensions.`,
        );
      }

      // The image is ready. Commit the texture and its optional layer in one edit.
      return auditManager.recordEdits(context.audit, () => {
        const undo = requireIdleUndo();
        undo.initEdit({
          textures: [],
          selected_texture: true,
          bitmap: true,
          collections: [],
        });
        const token = undo.current_save;
        try {
          if (texture.add() !== texture) {
            throw new Error(
              `A texture already exists at "${texture.path}". The existing texture was left unchanged.`,
            );
          }
          prepareTextureForMutation(project, texture);
          texture.layers_enabled = false;
          if (data) texture.fillParticle();
          applyTextureCreationSettings(texture, {
            name,
            width: finalWidth,
            height: finalHeight,
            group: resolvedGroup,
            pbrChannel: pbr_channel,
            renderMode: render_mode,
            renderSides: render_sides,
          });
          if (layer_name) {
            texture.activateLayers(false);
            if (texture.selected_layer)
              texture.selected_layer.name = layer_name;
          }
          const image = imageContent({url: texture.getDataURL()});
          Canvas.updateAll();
          undo.finishEdit('Agent created texture', {
            textures: [texture],
            selected_texture: true,
            bitmap: true,
            collections: [],
          });
          return {
            content: [
              {
                type: 'text' as const,
                text: JSON.stringify({
                  name: texture.name,
                  uuid: texture.uuid,
                  id: texture.id,
                  width: texture.width,
                  height: texture.height,
                }),
              },
              ...image.content,
            ],
          };
        } catch (error) {
          if (token && Undo === undo && undo.current_save === token) {
            undo.cancelEdit(true);
            if (project.textures.includes(texture)) texture.remove(true);
          }
          throw error;
        }
      });
    },
  }),

  defineTool({
    name: 'apply_texture',
    description:
      'Applies the given texture to the element with the specified ID.',
    annotations: {
      title: 'Apply Texture',
      destructiveHint: true,
    },
    parameters: applyTextureParameters,
    status: STATUS_STABLE,
    async execute({applyTo, id, texture}) {
      const element = findElementOrThrow(id);
      const projectTexture = texture
        ? findTextureOrThrow(texture)
        : Texture.getDefault();
      if (!projectTexture) {
        throw new Error(
          'No default texture available. Use create_texture first.',
        );
      }
      if (!Format.per_group_texture) {
        assertFaceTextureAssignmentSupported(projectTexture);
      }
      // Resolve `id` to the concrete set of cubes/meshes to texture.
      // - Group → all descendant cubes + meshes
      // - Cube / Mesh → that single element
      const targets: Array<Cube | Mesh> = [];
      if (element instanceof Group) {
        const collectDescendants = (group: Group) => {
          for (const child of group.children ?? []) {
            if (child instanceof Cube || child instanceof Mesh) {
              targets.push(child);
              continue;
            }
            if (child instanceof Group) collectDescendants(child);
          }
        };
        collectDescendants(element);
      } else if (element instanceof Cube || element instanceof Mesh) {
        targets.push(element);
      } else {
        throw new Error(
          `Element "${id}" is not a cube, mesh, or group — cannot apply texture to it.`,
        );
      }
      if (targets.length === 0) {
        throw new Error(
          `Element "${id}" resolved to no paintable cubes or meshes.`,
        );
      }
      // Per-group texture formats persist a texture on the owning Group rather
      // than on individual faces. Resolve that scope directly as well.
      if (Format.per_group_texture) {
        const groups =
          element instanceof Group
            ? [element]
            : element.parent instanceof Group
              ? [element.parent]
              : [];
        if (groups.length === 0) {
          throw new Error(
            `Element "${id}" has no owning group in this per-group texture format.`,
          );
        }
        Undo.initEdit({groups, collections: []});
        for (const group of groups) group.texture = projectTexture.uuid;
        Undo.finishEdit('Agent applied group texture', {
          groups,
          collections: [],
        });
        Canvas.updateAll();
        return JSON.stringify(
          {
            texture: {name: projectTexture.name, uuid: projectTexture.uuid},
            scope: {id, kind: 'per_group_texture'},
            target_groups: groups.map(group => ({
              name: group.name,
              uuid: group.uuid,
            })),
          },
          null,
          2,
        );
      }
      const faceTargets = targets as FaceTextureElementTarget[];
      const selectedFaces = new Map<
        FaceTextureElementTarget,
        ReadonlySet<string>
      >();
      if (applyTo === 'none') {
        for (const target of targets) {
          const selected =
            target instanceof Cube && target.box_uv
              ? Object.keys(target.faces)
              : (UVEditor.getSelectedFaces(target) ?? []);
          selectedFaces.set(
            target as FaceTextureElementTarget,
            new Set(selected),
          );
        }
      }
      const validTextureUuids = new Set(
        getProjectTextures().map(entry => entry.uuid),
      );
      const undoAspects: UndoAspects = {
        elements: targets,
        outliner: false,
        collections: [],
      };
      Undo.initEdit(undoAspects);
      const result = applyTextureToResolvedFaces(
        faceTargets,
        projectTexture.uuid,
        applyTo,
        selectedFaces,
        validTextureUuids,
      );
      Undo.finishEdit('Agent applied texture', undoAspects);
      // Force face-level render refresh so the viewport matches the data.
      // Canvas.updateAll() alone sometimes doesn't push new face materials
      // into the THREE.js render targets.
      Canvas.updateView({
        elements: targets,
        element_aspects: {faces: true, uv: true, geometry: false},
      });
      Canvas.updateAll();
      return JSON.stringify(
        {
          texture: {name: projectTexture.name, uuid: projectTexture.uuid},
          scope: {
            id,
            kind:
              element instanceof Group
                ? 'group'
                : element instanceof Cube
                  ? 'cube'
                  : 'mesh',
            face_mode: applyTo,
          },
          ...result,
        },
        null,
        2,
      );
    },
  }),

  defineTool({
    name: 'add_texture_group',
    description: 'Adds a new texture group with the given name.',
    annotations: {
      title: 'Add Texture Group',
      destructiveHint: true,
    },
    parameters: addTextureGroupParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({name, textures, is_material}) {
      const textureList = [
        ...new Map<string, Texture>(
          ((textures ?? []) as string[]).map((reference: string) => {
            const texture = findTextureOrThrow(reference);
            return [texture.uuid, texture] as const;
          }),
        ).values(),
      ];
      const beforeAspects = {
        textures: textureList,
        texture_groups: [] as TextureGroup[],
        collections: [],
      } as TextureGroupUndoAspects;
      Undo.initEdit(beforeAspects);
      let textureGroup: TextureGroup | undefined;
      try {
        textureGroup = new TextureGroup({name, is_material}).add();
        assignTexturesToGroup(textureGroup.uuid, textureList);
      } catch (error) {
        Undo.cancelEdit(true);
        if (textureGroup && TextureGroup.all.includes(textureGroup))
          textureGroup.remove();
        throw error;
      }
      Undo.finishEdit('Agent added texture group', {
        textures: textureList,
        texture_groups: [textureGroup],
        collections: [],
      } as TextureGroupUndoAspects);
      Canvas.updateAll();
      return `Added texture group ${textureGroup.name} with ID ${textureGroup.uuid}`;
    },
  }),

  defineTool({
    name: 'list_textures',
    description: 'Returns a list of all textures in the Blockbench editor.',
    annotations: {
      title: 'List Textures',
      readOnlyHint: true,
    },
    parameters: listTexturesParameters,
    status: STATUS_STABLE,
    async execute() {
      const textures = getProjectTextures();
      return JSON.stringify(
        textures.map(texture => ({
          name: texture.name,
          uuid: texture.uuid,
          id: texture.id,
          group: texture.group,
          is_default: Texture.getDefault()?.uuid === texture.uuid,
          effective_single_texture: Boolean(Format.single_texture),
        })),
      );
    },
  }),

  defineTool({
    name: 'get_texture',
    description:
      'Returns the image data of the given texture or default texture.',
    annotations: {
      title: 'Get Texture',
      readOnlyHint: true,
    },
    parameters: getTextureParameters,
    status: STATUS_STABLE,
    async execute({texture}) {
      if (!texture) {
        const defaultTexture = Texture.getDefault();
        if (!defaultTexture) {
          throw new Error(
            'No default texture available. Use create_texture first, or specify a texture ID.',
          );
        }
        return imageContent({url: defaultTexture.getDataURL()});
      }
      const image = findTextureOrThrow(texture);
      return imageContent({url: image.getDataURL()});
    },
  }),
  ...materialTools,

  defineTool({
    name: 'remove_texture',
    description:
      'Removes an entire texture from the visible project. If it is referenced, supply a replacement texture or explicitly clear references; otherwise the operation refuses before mutation. Reference rewrites and removal share one Undo transaction.',
    annotations: {
      title: 'Remove Texture',
      destructiveHint: true,
    },
    parameters: removeTextureParameters,
    status: STATUS_STABLE,
    async execute({texture, replacement, clear_references}, context) {
      const target = findTextureOrThrow(texture);
      const replacementTexture = replacement
        ? findTextureOrThrow(replacement)
        : undefined;
      if (replacementTexture?.uuid === target.uuid) {
        throw new Error(
          'The replacement texture must differ from the texture being removed.',
        );
      }
      const faceElements = [...Cube.all, ...Mesh.all];
      const referencedElements = faceElements.filter(element =>
        Object.values(element.faces).some(face => face.texture === target.uuid),
      );
      const referencedGroups = Group.all.filter(
        group => group.texture === target.uuid,
      );
      const referencedFaces = referencedElements.reduce(
        (count, element) =>
          count +
          Object.values(element.faces).filter(
            face => face.texture === target.uuid,
          ).length,
        0,
      );
      const referenceCount = referencedFaces + referencedGroups.length;
      if (referenceCount > 0 && !replacementTexture && !clear_references) {
        throw new Error(
          `Refusing to remove referenced texture "${target.name}" (${target.uuid}): ` +
            `${referencedFaces} face reference(s), ${referencedGroups.length} group reference(s). ` +
            'Supply replacement or explicitly set clear_references=true.',
        );
      }
      // The removal transaction must own a complete project-local bitmap copy;
      // otherwise Undo can reload pixels from an external file that changed.
      prepareTextureForMutation(context.project!, target);
      const wasSelected = Texture.selected?.uuid === target.uuid;
      const wasParticle = target.particle;
      const wasDefault = target.use_as_default;
      const beforeAspects = {
        textures: [target, ...(replacementTexture ? [replacementTexture] : [])],
        elements: referencedElements,
        groups: referencedGroups,
        selected_texture: true,
        bitmap: true,
        collections: [],
      } as UndoAspects;
      Undo.initEdit(beforeAspects);
      try {
        const nextReference = replacementTexture?.uuid ?? false;
        for (const element of referencedElements) {
          for (const face of Object.values(element.faces)) {
            if (face.texture === target.uuid) face.texture = nextReference;
          }
        }
        for (const group of referencedGroups) {
          group.texture = replacementTexture?.uuid ?? '';
        }
        target.remove(true);
        if (Texture.all.includes(target)) {
          throw new Error(
            'Blockbench did not remove the requested texture from the project.',
          );
        }
        const remainingFaceReferences = faceElements.reduce(
          (count, element) =>
            count +
            Object.values(element.faces).filter(
              face => face.texture === target.uuid,
            ).length,
          0,
        );
        const remainingGroupReferences = Group.all.filter(
          group => group.texture === target.uuid,
        ).length;
        if (remainingFaceReferences + remainingGroupReferences > 0) {
          throw new Error(
            `Removal verification found ${remainingFaceReferences} face and ` +
              `${remainingGroupReferences} group reference(s) still pointing to the removed texture.`,
          );
        }
        if (replacementTexture) {
          if (wasSelected) replacementTexture.select();
          if (wasParticle) replacementTexture.enableParticle();
          if (wasDefault) replacementTexture.setAsDefaultTexture();
        }
      } catch (error) {
        Undo.cancelEdit(true);
        throw error;
      }
      const afterAspects = {
        textures: replacementTexture ? [replacementTexture] : [],
        elements: referencedElements,
        groups: referencedGroups,
        selected_texture: true,
        bitmap: true,
        collections: [],
      } as UndoAspects;
      Undo.finishEdit('Agent removed texture', afterAspects);
      if (
        (
          Canvas as typeof Canvas & {
            layered_material?: unknown;
          }
        ).layered_material
      ) {
        Canvas.updateLayeredTextures();
      }
      Canvas.updateAllFaces();
      TextureAnimator.updateButton();
      BARS.updateConditions();
      if (Outliner.selected.length > 0) UVEditor.loadData();
      return JSON.stringify(
        {
          removed: {name: target.name, uuid: target.uuid},
          replacement: replacementTexture
            ? {name: replacementTexture.name, uuid: replacementTexture.uuid}
            : null,
          cleared_references: !replacementTexture && clear_references,
          rewritten_face_references: referencedFaces,
          rewritten_group_references: referencedGroups.length,
          remaining_textures: Texture.all.length,
          verified: true,
        },
        null,
        2,
      );
    },
  }),
];

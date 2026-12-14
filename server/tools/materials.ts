import {z} from 'zod';
import {defineTool, type ToolDefinition} from '@/lib/factories';
import {
  findTextureOrThrow,
  findTextureGroupOrThrow,
  getChannelTextureInfo,
} from '@/lib/util';
import {STATUS_EXPERIMENTAL, STATUS_STABLE} from '@/lib/constants';
import {
  applyMaterialChannelAssignments,
  resolveMaterialConfigPath,
  type MaterialChannel,
  type MaterialChannelAssignments,
} from '@/lib/materialConfig';
import {assertExternalWriteAllowed} from '@/lib/textureSafety';
import {pbrChannelEnum, textureIdSchema} from '@/lib/zodObjects';

export type TextureGroupUndoAspects = UndoAspects & {
  texture_groups: TextureGroup[];
};

type RuntimeTextureGroupMaterialConfig = TextureGroupMaterialConfig & {
  subsurface_value?: number;
};

function materialConfig(
  group: TextureGroup,
): RuntimeTextureGroupMaterialConfig {
  return group.material_config as RuntimeTextureGroupMaterialConfig;
}

function replaceNumericArray(
  target: number[],
  values: readonly number[],
): void {
  target.splice(0, target.length, ...values);
}

function resolveMaterialAssignments(
  textureGroup: TextureGroup,
  requests: Partial<Record<MaterialChannel, string | undefined>>,
  clearForUniform: Partial<Record<MaterialChannel, boolean>> = {},
) {
  const assignments: MaterialChannelAssignments = {};
  const targets: Texture[] = [];
  for (const channel of ['color', 'normal', 'height', 'mer'] as const) {
    const reference = requests[channel];
    if (reference === undefined && !clearForUniform[channel]) continue;
    if (reference === undefined || reference === 'none') {
      assignments[channel] = null;
      continue;
    }
    const texture = findTextureOrThrow(reference);
    assignments[channel] = texture;
    targets.push(texture);
  }
  const current = textureGroup.getTextures();
  const textures = [
    ...new Map(
      [...current, ...targets].map(texture => [texture.uuid, texture] as const),
    ).values(),
  ];
  const groups = [
    ...new Map(
      [
        textureGroup,
        ...targets.map(texture =>
          TextureGroup.all.find(group => group.uuid === texture.group),
        ),
      ]
        .filter((group): group is TextureGroup => Boolean(group))
        .map(group => [group.uuid, group] as const),
    ).values(),
  ];
  return {assignments, textures, groups};
}

export const createPbrMaterialParameters = z.object({
  name: z.string().describe('Name of the material.'),
  color_texture: z
    .string()
    .optional()
    .describe('Texture ID/name for the color (albedo) channel.'),
  normal_texture: z
    .string()
    .optional()
    .describe('Texture ID/name for the normal map channel.'),
  height_texture: z
    .string()
    .optional()
    .describe('Texture ID/name for the height/displacement map channel.'),
  mer_texture: z
    .string()
    .optional()
    .describe(
      'Texture ID/name for the MER (Metalness/Emissive/Roughness) channel.',
    ),
  color_value: z
    .array(z.number().min(0).max(255))
    .length(4)
    .optional()
    .describe(
      'Uniform RGBA color [R,G,B,A] when no color texture is provided.',
    ),
  mer_value: z
    .array(z.number().min(0).max(255))
    .length(3)
    .optional()
    .describe(
      'Uniform MER values [Metalness, Emissive, Roughness] (0-255) when no MER texture is provided.',
    ),
  subsurface_value: z
    .number()
    .min(0)
    .max(255)
    .optional()
    .describe(
      'Subsurface scattering value (0-255) for Bedrock 1.21.30+ materials.',
    ),
});

export const configureMaterialParameters = z
  .object({
    material: z.string().describe('Material name or UUID to configure.'),
    color_texture: z
      .string()
      .optional()
      .describe(
        "Texture ID/name for the color channel, or 'none' to use uniform color.",
      ),
    normal_texture: z
      .string()
      .optional()
      .describe("Texture ID/name for the normal map, or 'none' to remove."),
    height_texture: z
      .string()
      .optional()
      .describe("Texture ID/name for the height map, or 'none' to remove."),
    mer_texture: z
      .string()
      .optional()
      .describe(
        "Texture ID/name for MER channel, or 'none' to use uniform values.",
      ),
    color_value: z
      .array(z.number().min(0).max(255))
      .length(4)
      .optional()
      .describe('Uniform RGBA color [R,G,B,A] when no color texture.'),
    mer_value: z
      .array(z.number().min(0).max(255))
      .length(3)
      .optional()
      .describe('Uniform MER values [Metalness, Emissive, Roughness] (0-255).'),
    subsurface_value: z
      .number()
      .min(0)
      .max(255)
      .optional()
      .describe('Subsurface scattering value (0-255).'),
  })
  .refine(
    value =>
      Object.entries(value).some(
        ([key, entry]) => key !== 'material' && entry !== undefined,
      ),
    {message: 'Configure at least one material channel or uniform value.'},
  );

export const listMaterialsParameters = z.object({});

export const getMaterialInfoParameters = z.object({
  material: z.string().describe('Material name or UUID.'),
});

export const importTextureSetParameters = z.object({
  path: z.string().describe('Path to the .texture_set.json file to import.'),
});

export const assignTextureChannelParameters = z.object({
  material: z.string().describe('Material name or UUID.'),
  texture: textureIdSchema.describe('Texture name or UUID to assign.'),
  channel: pbrChannelEnum.describe('PBR channel to assign the texture to.'),
});

export const saveMaterialConfigParameters = z.object({
  material: z.string().describe('Material name or UUID to save.'),
  path: z
    .string()
    .min(1)
    .optional()
    .describe('Optional absolute .texture_set.json output path.'),
});
export const materialTools: ToolDefinition[] = [
  defineTool({
    name: 'create_pbr_material',
    description:
      'Creates a new PBR material (texture group with is_material=true) and optionally assigns textures to PBR channels. Use this for Minecraft Bedrock resource packs or any format supporting PBR.',
    annotations: {
      title: 'Create PBR Material',
      destructiveHint: true,
    },
    parameters: createPbrMaterialParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({
      name,
      color_texture,
      normal_texture,
      height_texture,
      mer_texture,
      color_value,
      mer_value,
      subsurface_value,
    }) {
      const channelReferences = [
        [color_texture, 'color'],
        [normal_texture, 'normal'],
        [height_texture, 'height'],
        [mer_texture, 'mer'],
      ] as const;
      const channelAssignments = channelReferences
        .filter((entry): entry is [string, (typeof entry)[1]] =>
          Boolean(entry[0]),
        )
        .map(([reference, channel]) => ({
          texture: findTextureOrThrow(reference),
          channel,
        }));
      const duplicateTexture = channelAssignments.find(
        ({texture}, index) =>
          channelAssignments.findIndex(
            candidate => candidate.texture.uuid === texture.uuid,
          ) !== index,
      );
      if (duplicateTexture) {
        throw new Error(
          `Texture "${duplicateTexture.texture.name}" cannot occupy more than one PBR channel.`,
        );
      }
      const texturesToAdd = [
        ...new Map(
          channelAssignments.map(
            ({texture}) => [texture.uuid, texture] as const,
          ),
        ).values(),
      ];
      Undo.initEdit({
        texture_groups: [],
        textures: texturesToAdd,
        collections: [],
      } as TextureGroupUndoAspects);
      let textureGroup: TextureGroup | undefined;
      try {
        textureGroup = new TextureGroup({name, is_material: true});
        if (color_value) {
          replaceNumericArray(
            textureGroup.material_config.color_value,
            color_value,
          );
        }
        if (mer_value) {
          replaceNumericArray(
            textureGroup.material_config.mer_value,
            mer_value,
          );
        }
        if (subsurface_value !== undefined) {
          materialConfig(textureGroup).subsurface_value = subsurface_value;
        }
        textureGroup.material_config.saved = false;
        textureGroup.add();
        for (const {texture, channel} of channelAssignments) {
          texture.group = textureGroup.uuid;
          texture.pbr_channel = channel;
        }
      } catch (error) {
        Undo.cancelEdit(true);
        if (textureGroup && TextureGroup.all.includes(textureGroup))
          textureGroup.remove();
        throw error;
      }
      Undo.finishEdit('Agent created PBR material', {
        texture_groups: [textureGroup],
        textures: texturesToAdd,
        collections: [],
      } as TextureGroupUndoAspects);
      textureGroup.updateMaterial();
      Canvas.updateAll();
      return JSON.stringify({
        success: true,
        material: {
          name: textureGroup.name,
          uuid: textureGroup.uuid,
          is_material: true,
          channels: {
            color: color_texture ? true : !!color_value,
            normal: !!normal_texture,
            height: !!height_texture,
            mer: mer_texture ? true : !!mer_value,
          },
        },
      });
    },
  }),

  defineTool({
    name: 'configure_material',
    description:
      "Configures an existing PBR material's properties including channel assignments, uniform values, and subsurface scattering.",
    annotations: {
      title: 'Configure Material',
      destructiveHint: true,
    },
    parameters: configureMaterialParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({
      material,
      color_texture,
      normal_texture,
      height_texture,
      mer_texture,
      color_value,
      mer_value,
      subsurface_value,
    }) {
      const textureGroup = findTextureGroupOrThrow(material);
      const resolved = resolveMaterialAssignments(
        textureGroup,
        {
          color: color_texture,
          normal: normal_texture,
          height: height_texture,
          mer: mer_texture,
        },
        {
          color: color_value !== undefined && color_texture === undefined,
          mer: mer_value !== undefined && mer_texture === undefined,
        },
      );
      Undo.initEdit({
        texture_groups: resolved.groups,
        textures: resolved.textures,
      } as TextureGroupUndoAspects);
      const changes = applyMaterialChannelAssignments(
        textureGroup.uuid,
        resolved.textures,
        resolved.assignments,
      );
      if (color_value) {
        replaceNumericArray(
          textureGroup.material_config.color_value,
          color_value,
        );
      }
      if (mer_value) {
        replaceNumericArray(textureGroup.material_config.mer_value, mer_value);
      }
      if (subsurface_value !== undefined) {
        materialConfig(textureGroup).subsurface_value = subsurface_value;
      }
      textureGroup.material_config.saved = false;
      Undo.finishEdit('Agent configured material');
      for (const group of resolved.groups) group.updateMaterial();
      Canvas.updateAll();
      return JSON.stringify(
        {
          material: {uuid: textureGroup.uuid, name: textureGroup.name},
          assigned_channels: changes.assigned,
          detached_texture_uuids: changes.detached,
          uniform_values: {
            color: [...textureGroup.material_config.color_value],
            mer: [...textureGroup.material_config.mer_value],
            subsurface: materialConfig(textureGroup).subsurface_value ?? null,
          },
        },
        null,
        2,
      );
    },
  }),

  defineTool({
    name: 'list_materials',
    description:
      'Lists all PBR materials (texture groups with is_material=true) and their assigned textures per channel.',
    annotations: {
      title: 'List Materials',
      readOnlyHint: true,
    },
    parameters: listMaterialsParameters,
    status: STATUS_STABLE,
    async execute() {
      const materials = TextureGroup.all.filter(
        (g: TextureGroup) => g.is_material,
      );
      const result = materials.map((group: TextureGroup) => {
        const textures = group.getTextures();
        return {
          name: group.name,
          uuid: group.uuid,
          channels: {
            color: getChannelTextureInfo(textures, 'color'),
            normal: getChannelTextureInfo(textures, 'normal'),
            height: getChannelTextureInfo(textures, 'height'),
            mer: getChannelTextureInfo(textures, 'mer'),
          },
          config: {
            color_value: group.material_config.color_value,
            mer_value: group.material_config.mer_value,
            subsurface_value: materialConfig(group).subsurface_value,
            saved: group.material_config.saved,
          },
        };
      });
      return JSON.stringify(result, null, 2);
    },
  }),

  defineTool({
    name: 'get_material_info',
    description:
      'Gets detailed information about a PBR material including the compiled texture_set.json preview for Bedrock export.',
    annotations: {
      title: 'Get Material Info',
      readOnlyHint: true,
    },
    parameters: getMaterialInfoParameters,
    status: STATUS_STABLE,
    async execute({material}) {
      const textureGroup = findTextureGroupOrThrow(material);
      const textures = textureGroup.getTextures();
      // Get compiled texture_set.json
      let textureSetJson = null;
      try {
        textureSetJson = textureGroup.material_config.compileForBedrock();
      } catch {
        // Format might not support texture_set.json
      }
      const result = {
        name: textureGroup.name,
        uuid: textureGroup.uuid,
        is_material: textureGroup.is_material,
        textures: textures.map((tex: Texture) => ({
          name: tex.name,
          uuid: tex.uuid,
          pbr_channel: tex.pbr_channel,
          width: tex.width,
          height: tex.height,
          render_mode: tex.render_mode,
          render_sides: tex.render_sides,
        })),
        config: {
          color_value: textureGroup.material_config.color_value,
          mer_value: textureGroup.material_config.mer_value,
          subsurface_value: materialConfig(textureGroup).subsurface_value,
          saved: textureGroup.material_config.saved,
          file_path: textureGroup.material_config.getFilePath(),
        },
        texture_set_json: textureSetJson,
      };
      return JSON.stringify(result, null, 2);
    },
  }),

  defineTool({
    name: 'import_texture_set',
    description:
      'Imports a Minecraft Bedrock texture_set.json file and creates a PBR material with the associated textures.',
    annotations: {
      title: 'Import Texture Set',
      destructiveHint: true,
      openWorldHint: true,
    },
    parameters: importTextureSetParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({path}) {
      // Validate path ends with texture_set.json
      if (!path.endsWith('.texture_set.json')) {
        throw new Error(
          "Path must end with '.texture_set.json'. Example: 'path/to/mytexture.texture_set.json'",
        );
      }
      const fs = requireNativeModule('fs');
      if (!fs) {
        throw new Error(
          'Blockbench did not grant access to the selected texture-set file.',
        );
      }
      if (!fs.existsSync(path)) {
        throw new Error(`File not found: ${path}`);
      }
      // Use Blockbench's importTextureSet function
      importTextureSet({path, name: path.split(/[/\\]/).pop()});
      return `Imported texture set from "${path}". Check the textures panel for the new material.`;
    },
  }),

  defineTool({
    name: 'assign_texture_channel',
    description:
      'Assigns a texture to a specific PBR channel within a material.',
    annotations: {
      title: 'Assign Texture Channel',
      destructiveHint: true,
    },
    parameters: assignTextureChannelParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({material, texture, channel}) {
      const textureGroup = findTextureGroupOrThrow(material);
      const tex = findTextureOrThrow(texture);
      const resolved = resolveMaterialAssignments(textureGroup, {
        [channel]: tex.uuid,
      });
      Undo.initEdit({
        texture_groups: resolved.groups,
        textures: resolved.textures,
      } as TextureGroupUndoAspects);
      const changes = applyMaterialChannelAssignments(
        textureGroup.uuid,
        resolved.textures,
        resolved.assignments,
      );
      textureGroup.material_config.saved = false;
      Undo.finishEdit('Agent assigned texture channel');
      for (const group of resolved.groups) group.updateMaterial();
      Canvas.updateAll();
      return JSON.stringify(
        {
          material: {uuid: textureGroup.uuid, name: textureGroup.name},
          texture: {uuid: tex.uuid, name: tex.name},
          channel,
          detached_texture_uuids: changes.detached,
        },
        null,
        2,
      );
    },
  }),

  defineTool({
    name: 'save_material_config',
    description:
      "Saves the material's texture_set.json file to disk (Bedrock format). Requires the color texture to have a valid file path.",
    annotations: {
      title: 'Save Material Config',
      destructiveHint: true,
      openWorldHint: true,
    },
    parameters: saveMaterialConfigParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({material, path}, context) {
      const textureGroup = findTextureGroupOrThrow(material);
      const colorTexture = textureGroup
        .getTextures()
        .find(texture => texture.pbr_channel === 'color') as
        | (Texture & {
            relative_path?: string;
          })
        | undefined;
      const filePath = resolveMaterialConfigPath({
        explicitPath: path,
        nativePath: textureGroup.material_config.getFilePath(),
        colorTexturePath:
          colorTexture?.path || colorTexture?.relative_path || null,
        projectSavePath: context.project?.save_path || null,
        materialName: textureGroup.name,
        pathApi: PathModule,
      });
      if (!filePath.toLocaleLowerCase().endsWith('.texture_set.json')) {
        throw new Error(
          "Material config path must end with '.texture_set.json'.",
        );
      }
      assertExternalWriteAllowed(
        filePath,
        context.project!,
        'save_material_config',
      );
      const fs = requireNativeModule('fs');
      if (!fs)
        throw new Error(
          'Blockbench did not grant filesystem access for this save.',
        );
      fs.mkdirSync(PathModule.dirname(filePath), {recursive: true});
      fs.writeFileSync(
        filePath,
        `${autoStringify(textureGroup.material_config.compileForBedrock())}\n`,
        'utf8',
      );
      textureGroup.material_config.saved = true;
      return JSON.stringify(
        {
          material: {uuid: textureGroup.uuid, name: textureGroup.name},
          path: filePath,
          saved: true,
        },
        null,
        2,
      );
    },
  }),
];

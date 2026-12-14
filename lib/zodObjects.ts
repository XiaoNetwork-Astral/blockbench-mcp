import {z} from 'zod';

export const vector2Schema = z
  .array(z.number())
  .length(2)
  .describe('2D vector [x, y].');

export const vector3Schema = z
  .array(z.number())
  .length(3)
  .describe('3D vector [x, y, z].');

/**
 * Creates a fresh vector schema. Reusing one Zod instance in a top-level tool
 * object makes some MCP schema converters emit an unresolved local $ref.
 */
export function vec3(description = '3D vector [x, y, z].') {
  return z.array(z.number()).length(3).describe(description);
}

export const blendModeEnum = z.enum([
  'default',
  'set_opacity',
  'color',
  'behind',
  'multiply',
  'add',
  'screen',
  'overlay',
  'difference',
]);

/** Layer blend modes (slightly different set for layers) */
export const layerBlendModeEnum = z.enum([
  'default',
  'set_opacity',
  'color',
  'multiply',
  'add',
  'darken',
  'lighten',
  'screen',
  'overlay',
  'difference',
  'alpha_mask',
]);

export const interpolationEnum = z.enum([
  'linear',
  'catmullrom',
  'bezier',
  'step',
]);

export const axisEnum = z.enum(['x', 'y', 'z']);

export const animationChannelEnum = z.enum(['rotation', 'position', 'scale']);

export const selectionActionEnum = z.enum([
  'select',
  'add',
  'remove',
  'toggle',
]);

export const brushShapeEnum = z.enum(['square', 'circle']);

/** Auto UV settings: 0=disabled, 1=enabled, 2=relative */
export const autoUvEnum = z.enum(['0', '1', '2']);

export const faceEnum = z.enum([
  'north',
  'south',
  'east',
  'west',
  'up',
  'down',
]);

export const meshSelectionModeEnum = z.enum(['vertex', 'edge', 'face']);

export const uvMappingModeEnum = z.enum([
  'project',
  'unwrap',
  'cylinder',
  'sphere',
]);

export const fillModeEnum = z.enum([
  'color',
  'color_connected',
  'face',
  'element',
  'selected_elements',
  'selection',
]);

export const drawShapeEnum = z.enum([
  'rectangle',
  'rectangle_h',
  'ellipse',
  'ellipse_h',
]);

export const copyBrushModeEnum = z.enum(['copy', 'sample', 'pattern']);

export const brushModifierEnum = z.enum(['none', 'pressure', 'tilt']);

export const pbrChannelEnum = z.enum(['color', 'normal', 'height', 'mer']);

export const renderModeEnum = z.enum([
  'default',
  'emissive',
  'additive',
  'layered',
]);

export const renderSidesEnum = z.enum(['auto', 'front', 'double']);

export const loopModeEnum = z.enum(['once', 'loop', 'hold']);

/** Java Edition display slots stored under Project.display_settings. */
export const displaySlotEnum = z.enum([
  'thirdperson_righthand',
  'thirdperson_lefthand',
  'firstperson_righthand',
  'firstperson_lefthand',
  'ground',
  'gui',
  'head',
  'embedded',
  'fixed',
  'on_shelf',
]);

export const colorSchema = z.union([
  z.array(z.number().min(0).max(255)).length(4).describe('RGBA [R, G, B, A]'),
  z
    .string()
    .regex(
      /^(?:#(?:[A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})|[a-z]{3,20})$/,
      'Hex color #RRGGBB or #RRGGBBAA, or named color',
    ),
]);

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, 'Six-digit hex color')
  .describe('Color as hex string (e.g., #FF0000).');

export const timeRangeSchema = z.object({
  start: z.number().describe('Start time in seconds.'),
  end: z.number().describe('End time in seconds.'),
});

export const elementIdSchema = z
  .string()
  .describe('ID or name of the element.');

export const meshIdOptionalSchema = z
  .string()
  .optional()
  .describe('ID or name of the mesh. If not provided, uses selected mesh.');

export const meshIdSchema = z.string().describe('ID or name of the mesh.');

export const textureIdOptionalSchema = z
  .string()
  .optional()
  .describe('Texture ID or name. If not provided, uses selected texture.');

export const textureIdSchema = z.string().describe('Texture ID or name.');

export const animationIdOptionalSchema = z
  .string()
  .optional()
  .describe('Animation UUID or name. If not provided, uses current animation.');

export const boneNameSchema = z.string().describe('Name of the bone/group.');

export const cubeIdOptionalSchema = z
  .string()
  .optional()
  .describe('ID or name of the cube. If not provided, uses selected cube.');

export const cubeIdSchema = z.string().describe('ID or name of the cube.');

export const faceKeysOptionalSchema = z
  .array(z.string())
  .optional()
  .describe('Specific face keys. If not provided, uses all/selected faces.');

export const opacitySchema = z
  .number()
  .min(0)
  .max(255)
  .describe('Opacity (0-255).');

export const brushSizeSchema = z
  .number()
  .min(1)
  .max(100)
  .describe('Brush size.');

export const brushSoftnessSchema = z
  .number()
  .min(0)
  .max(100)
  .describe('Brush softness percentage.');

export const coordinateSchema = z.object({
  x: z.number().describe('X coordinate.'),
  y: z.number().describe('Y coordinate.'),
});

export const uvRotationAngleEnum = z.enum(['-90', '90', '180']);

export const stretchSchema = z
  .array(z.number())
  .length(3)
  .describe('Stretch values [x, y, z].');

export const size2dSchema = z
  .array(z.number())
  .length(2)
  .describe('Size [width, height].');

export const cubeSchema = z.object({
  name: z.string(),
  origin: vec3()
    .optional()
    .default([0, 0, 0])
    .describe('Pivot point of the cube.'),
  from: vec3()
    .optional()
    .default([0, 0, 0])
    .describe('Starting point of the cube.'),
  to: vec3()
    .optional()
    .default([1, 1, 1])
    .describe('Ending point of the cube.'),
  rotation: vec3()
    .optional()
    .default([0, 0, 0])
    .describe('Rotation of the cube.'),
  inflate: z.number().optional().default(0),
  mirror_uv: z.boolean().optional().default(false),
  shade: z.boolean().optional().default(true),
  visibility: z.boolean().optional().default(true),
  autouv: autoUvEnum.optional(),
  uv_offset: vector2Schema.optional(),
  face_uv: z
    .object({
      north: z.array(z.number()).length(4).optional(),
      south: z.array(z.number()).length(4).optional(),
      east: z.array(z.number()).length(4).optional(),
      west: z.array(z.number()).length(4).optional(),
      up: z.array(z.number()).length(4).optional(),
      down: z.array(z.number()).length(4).optional(),
    })
    .optional()
    .describe('Optional per-face Blockbench UV rectangles [u1,v1,u2,v2].'),
});

export const meshSchema = z.object({
  name: z.string(),
  position: vec3()
    .optional()
    .default([0, 0, 0])
    .describe('Position of the mesh.'),
  rotation: vec3()
    .optional()
    .default([0, 0, 0])
    .describe('Rotation of the mesh.'),
  scale: vec3().optional().default([1, 1, 1]).describe('Scale of the mesh.'),
  vertices: z
    .array(vec3('Vertex coordinates in the mesh.'))
    .optional()
    .default([])
    .describe('Vertices of the mesh.'),
});

export const keyframeDataSchema = z.object({
  time: z.number().describe('Time in seconds for the keyframe.'),
  values: z
    .union([vec3(), z.number()])
    .optional()
    .describe(
      'Values: [x,y,z] for position/rotation, number for uniform scale.',
    ),
  interpolation: interpolationEnum
    .optional()
    .default('linear')
    .describe('Interpolation type for the keyframe.'),
  bezier_handles: z
    .object({
      left_time: z.number().optional(),
      left_value: z.union([vec3(), z.number()]).optional(),
      right_time: z.number().optional(),
      right_value: z.union([vec3(), z.number()]).optional(),
    })
    .optional()
    .describe('Bezier handle positions for bezier interpolation.'),
});

export const brushSettingsSchema = z
  .object({
    size: brushSizeSchema.optional(),
    opacity: opacitySchema.optional(),
    softness: brushSoftnessSchema.optional(),
    shape: brushShapeEnum.optional().describe('Brush shape.'),
    color: hexColorSchema.optional().describe('Brush color as hex string.'),
    blend_mode: blendModeEnum.optional().describe('Brush blend mode.'),
  })
  .optional()
  .describe('Brush settings to apply.');

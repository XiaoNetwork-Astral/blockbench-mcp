import {z} from 'zod';
import {defineTool, type ToolDefinition} from '@/lib/factories';
import {STATUS_EXPERIMENTAL} from '@/lib/constants';
import {
  getAndActivateTexture,
  resolveTexture,
  setBarItemValue,
} from '@/lib/util';
import {editTextureWithUndo} from '@/lib/textureSafety';
import {getDeterministicShapeGeometry} from '@/lib/toolFixes';
import {
  colorMatchMask,
  combineSelectionMasks,
  ellipseSelectionMask,
  invertSelectionMask,
  rasterStroke,
  rectangleSelectionMask,
  resizeSelectionMask,
} from '@/lib/paintMath';
import {
  textureIdOptionalSchema,
  hexColorSchema,
  opacitySchema,
  brushSizeSchema,
  brushSoftnessSchema,
  brushShapeEnum,
  blendModeEnum,
  fillModeEnum,
  drawShapeEnum,
  copyBrushModeEnum,
  brushModifierEnum,
  coordinateSchema,
  brushSettingsSchema,
} from '@/lib/zodObjects';
import {
  assertTexturePoint,
  setPaintColor,
  fillGeometryMask,
  paintColor,
  applyPixelMask,
  getRuntimePainter,
  blendPaintPixel,
  mirrorTransforms,
  compositeOperation,
  colorHex,
  mirroredPoints,
  paintDabs,
  setBlockbenchSetting,
  getRuntimeStateMemory,
  type BrushPreset,
} from '@/src/blockbench/painting';

import {editTextureSelection} from '@/src/blockbench/textureSelection';
import {
  manageTextureLayer,
  textureLayerManagementParameters,
} from '@/src/blockbench/textureLayers';
export {textureLayerManagementParameters} from '@/src/blockbench/textureLayers';

export const paintFillToolParameters = z.object({
  texture_id: textureIdOptionalSchema,
  x: z.number().describe('X coordinate to start fill.'),
  y: z.number().describe('Y coordinate to start fill.'),
  color: hexColorSchema.describe('Fill color as hex string.'),
  opacity: opacitySchema
    .optional()
    .default(255)
    .describe('Fill opacity (0-255).'),
  tolerance: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .default(0)
    .describe('Color tolerance for fill.'),
  fill_mode: fillModeEnum
    .optional()
    .default('color_connected')
    .describe('Fill mode.'),
  blend_mode: blendModeEnum
    .optional()
    .default('default')
    .describe('Fill blend mode.'),
});

export const drawShapeToolParameters = z.object({
  texture_id: textureIdOptionalSchema,
  shape: drawShapeEnum.describe("Shape to draw. '_h' suffix means hollow."),
  start: coordinateSchema.extend({
    x: z.number().describe('Start X coordinate.'),
    y: z.number().describe('Start Y coordinate.'),
  }),
  end: coordinateSchema.extend({
    x: z.number().describe('End X coordinate.'),
    y: z.number().describe('End Y coordinate.'),
  }),
  color: hexColorSchema.describe('Shape color as hex string.'),
  line_width: z
    .number()
    .min(1)
    .max(50)
    .optional()
    .default(1)
    .describe('Line width for hollow shapes.'),
  opacity: opacitySchema
    .optional()
    .default(255)
    .describe('Shape opacity (0-255).'),
  blend_mode: blendModeEnum
    .optional()
    .default('default')
    .describe('Shape blend mode.'),
});

export const gradientToolParameters = z.object({
  texture_id: textureIdOptionalSchema,
  start: coordinateSchema.extend({
    x: z.number().describe('Gradient start X coordinate.'),
    y: z.number().describe('Gradient start Y coordinate.'),
  }),
  end: coordinateSchema.extend({
    x: z.number().describe('Gradient end X coordinate.'),
    y: z.number().describe('Gradient end Y coordinate.'),
  }),
  start_color: hexColorSchema.describe('Start color as hex string.'),
  end_color: hexColorSchema.describe('End color as hex string.'),
  opacity: opacitySchema
    .optional()
    .default(255)
    .describe('Gradient opacity (0-255).'),
  blend_mode: blendModeEnum
    .optional()
    .default('default')
    .describe('Gradient blend mode.'),
});

export const colorPickerToolParameters = z.object({
  texture_id: textureIdOptionalSchema,
  x: z.number().describe('X coordinate to pick color from.'),
  y: z.number().describe('Y coordinate to pick color from.'),
  set_as_secondary: z
    .boolean()
    .optional()
    .default(false)
    .describe('Set as secondary color instead of primary.'),
  pick_opacity: z
    .boolean()
    .optional()
    .default(false)
    .describe("Also pick and apply the pixel's opacity."),
});

export const copyBrushToolParameters = z.object({
  texture_id: textureIdOptionalSchema,
  source: coordinateSchema.extend({
    x: z.number().describe('Source X coordinate to copy from.'),
    y: z.number().describe('Source Y coordinate to copy from.'),
  }),
  target: coordinateSchema.extend({
    x: z.number().describe('Target X coordinate to paste to.'),
    y: z.number().describe('Target Y coordinate to paste to.'),
  }),
  brush_size: brushSizeSchema
    .optional()
    .default(1)
    .describe('Copy brush size.'),
  opacity: opacitySchema
    .optional()
    .default(255)
    .describe('Copy opacity (0-255).'),
  mode: copyBrushModeEnum
    .optional()
    .default('copy')
    .describe('Copy brush mode.'),
});

export const eraserToolParameters = z.object({
  texture_id: textureIdOptionalSchema,
  coordinates: z
    .array(
      coordinateSchema.extend({
        x: z.number().describe('X coordinate to erase at.'),
        y: z.number().describe('Y coordinate to erase at.'),
      }),
    )
    .min(1)
    .describe('Array of coordinates to erase at.'),
  brush_size: brushSizeSchema
    .optional()
    .default(1)
    .describe('Eraser brush size.'),
  opacity: opacitySchema
    .optional()
    .default(255)
    .describe('Eraser opacity (0-255).'),
  softness: brushSoftnessSchema
    .optional()
    .default(0)
    .describe('Eraser softness percentage.'),
  shape: brushShapeEnum.optional().default('square').describe('Eraser shape.'),
  connect_strokes: z
    .boolean()
    .optional()
    .default(true)
    .describe('Whether to connect erase strokes with lines.'),
});

export const paintSettingsParameters = z.object({
  mirror_painting: z
    .object({
      enabled: z.boolean().describe('Enable mirror painting.'),
      axis: z
        .array(z.enum(['x', 'z']))
        .min(1)
        .optional()
        .describe('Blockbench mirror axes (X and/or Z).'),
      texture: z.boolean().optional().describe('Enable texture mirroring.'),
      texture_center: coordinateSchema
        .extend({
          x: z.number().describe('X coordinate of texture mirror center.'),
          y: z.number().describe('Y coordinate of texture mirror center.'),
        })
        .optional()
        .describe('Texture mirror center.'),
    })
    .optional()
    .describe('Mirror painting settings.'),
  lock_alpha: z
    .boolean()
    .optional()
    .describe('Lock alpha channel while painting.'),
  pixel_perfect: z
    .boolean()
    .optional()
    .describe('Enable pixel perfect drawing.'),
  paint_side_restrict: z
    .boolean()
    .optional()
    .describe('Restrict painting to current face side.'),
  color_erase_mode: z.boolean().optional().describe('Enable color erase mode.'),
  brush_opacity_modifier: brushModifierEnum
    .optional()
    .describe('Brush opacity modifier for stylus.'),
  brush_size_modifier: brushModifierEnum
    .optional()
    .describe('Brush size modifier for stylus.'),
  paint_with_stylus_only: z
    .boolean()
    .optional()
    .describe('Only allow painting with stylus input.'),
  pick_color_opacity: z
    .boolean()
    .optional()
    .describe('Pick opacity when using color picker.'),
  pick_combined_color: z
    .boolean()
    .optional()
    .describe('Pick combined layer colors.'),
});

export const paintWithBrushParameters = z.object({
  texture_id: textureIdOptionalSchema,
  coordinates: z
    .array(
      coordinateSchema.extend({
        x: z.number().describe('X coordinate on texture.'),
        y: z.number().describe('Y coordinate on texture.'),
      }),
    )
    .min(1)
    .describe('Array of coordinates to paint at.'),
  brush_settings: brushSettingsSchema,
  connect_strokes: z
    .boolean()
    .optional()
    .default(true)
    .describe('Whether to connect paint strokes with lines.'),
});

export const createBrushPresetParameters = z.object({
  name: z.string().describe('Name of the brush preset.'),
  size: brushSizeSchema.optional().default(1),
  opacity: opacitySchema.optional().default(255),
  softness: brushSoftnessSchema.optional().default(0),
  shape: brushShapeEnum.optional().default('square').describe('Brush shape.'),
  color: hexColorSchema
    .optional()
    .default('#000000')
    .describe('Brush color as hex string.'),
  blend_mode: blendModeEnum
    .optional()
    .default('default')
    .describe('Brush blend mode.'),
  pixel_perfect: z
    .boolean()
    .optional()
    .default(false)
    .describe('Enable pixel perfect drawing.'),
});

export const loadBrushPresetParameters = z.object({
  preset_name: z.string().describe('Name of the brush preset to load.'),
});

export const textureSelectionParameters = z.object({
  action: z
    .enum([
      'select_rectangle',
      'select_ellipse',
      'select_all',
      'clear_selection',
      'invert_selection',
      'expand_selection',
      'contract_selection',
    ])
    .describe('Selection action to perform.'),
  texture_id: textureIdOptionalSchema,
  coordinates: z
    .object({
      x1: z.number().describe('Start X coordinate.'),
      y1: z.number().describe('Start Y coordinate.'),
      x2: z.number().describe('End X coordinate.'),
      y2: z.number().describe('End Y coordinate.'),
    })
    .optional()
    .describe('Selection area coordinates.'),
  radius: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('Radius for expand or contract operations.'),
  mode: z
    .enum(['create', 'add', 'subtract', 'intersect'])
    .optional()
    .default('create')
    .describe('Selection mode.'),
});

export const paintTools: ToolDefinition[] = [
  defineTool({
    name: 'paint_fill_tool',
    description: 'Uses the fill/bucket tool to fill areas with color.',
    annotations: {
      title: 'Paint Fill Tool',
      destructiveHint: true,
    },
    parameters: paintFillToolParameters,
    status: STATUS_EXPERIMENTAL,
    async execute(
      {texture_id, x, y, color, opacity, tolerance, fill_mode, blend_mode},
      context,
    ) {
      const texture = getAndActivateTexture(texture_id);
      assertTexturePoint(texture, {x, y}, 'Fill coordinate');
      setPaintColor(color);
      setBarItemValue('slider_brush_opacity', opacity);
      setBarItemValue('fill_mode', fill_mode);
      setBarItemValue('blend_mode', blend_mode);
      let changedPixels = 0;
      editTextureWithUndo(context.project!, texture, 'Fill texture', canvas => {
        const ctx = canvas.getContext('2d');
        if (!ctx)
          throw new Error('Blockbench could not open the texture canvas.');
        const {offset} = texture.getActiveCanvas();
        const localX = Math.floor(x - offset[0]);
        const localY = Math.floor(y - offset[1]);
        let mask: Uint8Array;
        if (fill_mode === 'color' || fill_mode === 'color_connected') {
          const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
          mask = colorMatchMask(
            image.data,
            canvas.width,
            canvas.height,
            localX,
            localY,
            tolerance,
            fill_mode === 'color_connected',
            (sampleX, sampleY) =>
              Boolean(
                texture.selection.allow(
                  sampleX + offset[0],
                  sampleY + offset[1],
                ),
              ),
          );
        } else if (fill_mode === 'selection') {
          mask = new Uint8Array(canvas.width * canvas.height);
          for (let sampleY = 0; sampleY < canvas.height; sampleY++) {
            for (let sampleX = 0; sampleX < canvas.width; sampleX++) {
              mask[sampleY * canvas.width + sampleX] = Number(
                Boolean(
                  texture.selection.allow(
                    sampleX + offset[0],
                    sampleY + offset[1],
                  ),
                ),
              );
            }
          }
        } else {
          mask = fillGeometryMask(texture, canvas, offset, fill_mode, {x, y});
          for (let index = 0; index < mask.length; index++) {
            if (!mask[index]) continue;
            const sampleX = index % canvas.width;
            const sampleY = Math.floor(index / canvas.width);
            if (
              !texture.selection.allow(sampleX + offset[0], sampleY + offset[1])
            ) {
              mask[index] = 0;
            }
          }
        }
        const fillColor = paintColor(color);
        const fillOpacity = opacity / 255;
        changedPixels = applyPixelMask(ctx, mask, base => {
          const painter = getRuntimePainter();
          if (painter.erase_mode) {
            return painter.lock_alpha
              ? base
              : {...base, a: base.a * (1 - fillOpacity)};
          }
          return blendPaintPixel(base, fillColor, fillOpacity, blend_mode);
        });
      });
      Canvas.updateAll();
      return (
        'Filled ' +
        changedPixels +
        ' pixel' +
        (changedPixels === 1 ? '' : 's') +
        ' at (' +
        x +
        ', ' +
        y +
        ') on texture "' +
        texture.name +
        '".'
      );
    },
  }),

  defineTool({
    name: 'draw_shape_tool',
    description: 'Draws geometric shapes on textures.',
    annotations: {
      title: 'Draw Shape Tool',
      destructiveHint: true,
    },
    parameters: drawShapeToolParameters,
    status: STATUS_EXPERIMENTAL,
    async execute(
      {texture_id, shape, start, end, color, line_width, opacity, blend_mode},
      context,
    ) {
      const texture = getAndActivateTexture(texture_id);
      assertTexturePoint(texture, start, 'Shape start');
      assertTexturePoint(texture, end, 'Shape end');
      setPaintColor(color);
      setBarItemValue('slider_brush_opacity', opacity);
      setBarItemValue('slider_brush_size', line_width);
      setBarItemValue('blend_mode', blend_mode);
      setBarItemValue('draw_shape_type', shape);
      const pairs = mirrorTransforms(texture).map(transform => ({
        start: transform(start),
        end: transform(end),
      }));
      const hollow = shape.endsWith('_h');
      editTextureWithUndo(context.project!, texture, 'Draw shape', canvas => {
        const ctx = canvas.getContext('2d');
        if (!ctx)
          throw new Error('Blockbench could not open the texture canvas.');
        const {offset} = texture.getActiveCanvas();
        texture.selection.maskCanvas(ctx, offset);
        try {
          ctx.fillStyle = color;
          ctx.strokeStyle = color;
          ctx.lineWidth = line_width;
          ctx.globalAlpha = opacity / 255;
          ctx.globalCompositeOperation = compositeOperation(blend_mode);
          for (const pair of pairs) {
            const geometry = getDeterministicShapeGeometry(
              shape,
              pair.start,
              pair.end,
            );
            if (geometry.kind === 'rectangle') {
              const drawX = geometry.x - offset[0];
              const drawY = geometry.y - offset[1];
              if (
                hollow &&
                geometry.width > line_width &&
                geometry.height > line_width
              ) {
                const inset = line_width / 2;
                ctx.strokeRect(
                  drawX + inset,
                  drawY + inset,
                  geometry.width - line_width,
                  geometry.height - line_width,
                );
              } else {
                ctx.fillRect(drawX, drawY, geometry.width, geometry.height);
              }
            } else {
              ctx.beginPath();
              ctx.ellipse(
                geometry.centerX - offset[0],
                geometry.centerY - offset[1],
                geometry.radiusX,
                geometry.radiusY,
                0,
                0,
                Math.PI * 2,
              );
              if (hollow) ctx.stroke();
              else ctx.fill();
            }
          }
        } finally {
          ctx.restore();
        }
      });
      Canvas.updateAll();
      return (
        'Drew ' +
        shape +
        ' from (' +
        start.x +
        ', ' +
        start.y +
        ') to (' +
        end.x +
        ', ' +
        end.y +
        ') on texture "' +
        texture.name +
        '".'
      );
    },
  }),

  defineTool({
    name: 'gradient_tool',
    description: 'Applies gradients to textures.',
    annotations: {
      title: 'Gradient Tool',
      destructiveHint: true,
    },
    parameters: gradientToolParameters,
    status: STATUS_EXPERIMENTAL,
    async execute(
      {texture_id, start, end, start_color, end_color, opacity, blend_mode},
      context,
    ) {
      const texture = getAndActivateTexture(texture_id);
      assertTexturePoint(texture, start, 'Gradient start');
      assertTexturePoint(texture, end, 'Gradient end');
      setPaintColor(start_color);
      setPaintColor(end_color, true);
      setBarItemValue('slider_brush_opacity', opacity);
      setBarItemValue('blend_mode', blend_mode);
      const pairs = mirrorTransforms(texture).map(transform => ({
        start: transform(start),
        end: transform(end),
      }));
      editTextureWithUndo(
        context.project!,
        texture,
        'Apply gradient',
        canvas => {
          const ctx = canvas.getContext('2d');
          if (!ctx)
            throw new Error('Blockbench could not open the texture canvas.');
          const {offset} = texture.getActiveCanvas();
          texture.selection.maskCanvas(ctx, offset);
          try {
            ctx.globalAlpha = opacity / 255;
            ctx.globalCompositeOperation = compositeOperation(blend_mode);
            for (const pair of pairs) {
              const gradient = ctx.createLinearGradient(
                pair.start.x - offset[0],
                pair.start.y - offset[1],
                pair.end.x - offset[0],
                pair.end.y - offset[1],
              );
              gradient.addColorStop(0, start_color);
              gradient.addColorStop(1, end_color);
              ctx.fillStyle = gradient;
              ctx.fillRect(0, 0, canvas.width, canvas.height);
            }
          } finally {
            ctx.restore();
          }
        },
      );
      Canvas.updateAll();
      return (
        'Applied a gradient from (' +
        start.x +
        ', ' +
        start.y +
        ') to (' +
        end.x +
        ', ' +
        end.y +
        ') on texture "' +
        texture.name +
        '".'
      );
    },
  }),

  defineTool({
    name: 'color_picker_tool',
    description:
      'Picks colors from textures and sets them as the active color.',
    annotations: {
      title: 'Color Picker Tool',
      readOnlyHint: false,
      destructiveHint: false,
    },
    writableProject: false,
    parameters: colorPickerToolParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({texture_id, x, y, set_as_secondary, pick_opacity}) {
      const texture = getAndActivateTexture(texture_id);
      assertTexturePoint(texture, {x, y}, 'Picker coordinate', true);
      const pixel = texture.ctx.getImageData(
        Math.floor(x),
        Math.floor(y),
        1,
        1,
      ).data;
      const color = colorHex(pixel[0], pixel[1], pixel[2]);
      setPaintColor(color, set_as_secondary);
      if (pick_opacity) setBarItemValue('slider_brush_opacity', pixel[3]);
      return (
        'Picked color ' +
        color +
        (pick_opacity ? ' with opacity ' + pixel[3] : '') +
        ' from (' +
        x +
        ', ' +
        y +
        ') on texture "' +
        texture.name +
        '".'
      );
    },
  }),

  defineTool({
    name: 'copy_brush_tool',
    description: 'Uses the copy/clone brush to copy texture areas.',
    annotations: {
      title: 'Copy Brush Tool',
      destructiveHint: true,
    },
    parameters: copyBrushToolParameters,
    status: STATUS_EXPERIMENTAL,
    async execute(
      {texture_id, source, target, brush_size, opacity, mode},
      context,
    ) {
      const texture = getAndActivateTexture(texture_id);
      assertTexturePoint(texture, source, 'Copy source');
      assertTexturePoint(texture, target, 'Copy target');
      setBarItemValue('slider_brush_size', brush_size);
      setBarItemValue('slider_brush_opacity', opacity);
      setBarItemValue('copy_brush_mode', mode);
      editTextureWithUndo(
        context.project!,
        texture,
        'Copy brush',
        canvas => {
          const ctx = canvas.getContext('2d');
          if (!ctx)
            throw new Error('Blockbench could not open the texture canvas.');
          const {offset} = texture.getActiveCanvas();
          const snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const targets = mirroredPoints(texture, [target]);
          for (const brushTarget of targets) {
            paintDabs(
              texture,
              ctx,
              [brushTarget],
              brush_size,
              0,
              'circle',
              (base, localOpacity, pixelX, pixelY) => {
                let sourceX: number;
                let sourceY: number;
                if (mode === 'pattern') {
                  const gridStartX = source.x - brush_size / 2;
                  const gridStartY = source.y - brush_size / 2;
                  sourceX = Math.floor(
                    gridStartX +
                      ((pixelX + brush_size * 200 - (gridStartX % brush_size)) %
                        brush_size),
                  );
                  sourceY = Math.floor(
                    gridStartY +
                      ((pixelY + brush_size * 200 - (gridStartY % brush_size)) %
                        brush_size),
                  );
                } else {
                  sourceX = Math.round(source.x + pixelX - brushTarget.x);
                  sourceY = Math.round(source.y + pixelY - brushTarget.y);
                }
                const localX = sourceX - offset[0];
                const localY = sourceY - offset[1];
                if (
                  localX < 0 ||
                  localY < 0 ||
                  localX >= snapshot.width ||
                  localY >= snapshot.height
                )
                  return base;
                const index = (localY * snapshot.width + localX) * 4;
                const sampled = {
                  r: snapshot.data[index],
                  g: snapshot.data[index + 1],
                  b: snapshot.data[index + 2],
                  a: snapshot.data[index + 3] / 255,
                };
                const result = Painter.combineColors(
                  base,
                  sampled,
                  (opacity / 255) * localOpacity,
                );
                if (getRuntimePainter().lock_alpha) result.a = base.a;
                return result;
              },
            );
          }
        },
        true,
      );
      Canvas.updateAll();
      return (
        'Applied ' +
        mode +
        ' brush from (' +
        source.x +
        ', ' +
        source.y +
        ') to (' +
        target.x +
        ', ' +
        target.y +
        ') on texture "' +
        texture.name +
        '".'
      );
    },
  }),

  defineTool({
    name: 'eraser_tool',
    description: 'Erases parts of textures with customizable settings.',
    annotations: {
      title: 'Eraser Tool',
      destructiveHint: true,
    },
    parameters: eraserToolParameters,
    status: STATUS_EXPERIMENTAL,
    async execute(
      {
        texture_id,
        coordinates,
        brush_size,
        opacity,
        softness,
        shape,
        connect_strokes,
      },
      context,
    ) {
      const texture = getAndActivateTexture(texture_id);
      for (const coordinate of coordinates) {
        assertTexturePoint(texture, coordinate, 'Eraser coordinate');
      }
      setBarItemValue('slider_brush_size', brush_size);
      setBarItemValue('slider_brush_opacity', opacity);
      setBarItemValue('slider_brush_softness', softness);
      setBarItemValue('brush_shape', shape);
      if (getRuntimePainter().lock_alpha) {
        return (
          'Alpha is locked, so the eraser left texture "' +
          texture.name +
          '" unchanged.'
        );
      }
      const points = mirroredPoints(
        texture,
        rasterStroke(coordinates, connect_strokes),
      );
      editTextureWithUndo(
        context.project!,
        texture,
        'Erase texture',
        canvas => {
          const ctx = canvas.getContext('2d');
          if (!ctx)
            throw new Error('Blockbench could not open the texture canvas.');
          paintDabs(
            texture,
            ctx,
            points,
            brush_size,
            softness,
            shape,
            (base, localOpacity) => ({
              ...base,
              a: base.a * (1 - (opacity / 255) * localOpacity),
            }),
          );
        },
        true,
      );
      Canvas.updateAll();
      return (
        'Erased along ' +
        coordinates.length +
        ' stroke point' +
        (coordinates.length === 1 ? '' : 's') +
        ' on texture "' +
        texture.name +
        '".'
      );
    },
  }),

  defineTool({
    name: 'paint_settings',
    description: 'Configures paint mode settings and preferences.',
    project: 'none',
    annotations: {
      title: 'Paint Settings',
      destructiveHint: true,
    },
    parameters: paintSettingsParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({
      mirror_painting,
      lock_alpha,
      pixel_perfect,
      paint_side_restrict,
      color_erase_mode,
      brush_opacity_modifier,
      brush_size_modifier,
      paint_with_stylus_only,
      pick_color_opacity,
      pick_combined_color,
    }) {
      const updates: string[] = [];
      if (mirror_painting !== undefined) {
        setBarItemValue('mirror_painting', mirror_painting.enabled);
        const painter = getRuntimePainter();
        painter.mirror_painting = mirror_painting.enabled;
        const options = painter.mirror_painting_options;
        if (!options)
          throw new Error(
            'This Blockbench build does not expose mirror-painting options.',
          );
        if (mirror_painting.axis !== undefined) {
          const axes = new Set(mirror_painting.axis);
          options.axis.x = axes.has('x');
          options.axis.z = axes.has('z');
        }
        if (mirror_painting.texture !== undefined) {
          options.texture = mirror_painting.texture;
        }
        if (mirror_painting.texture_center !== undefined) {
          options.texture_center = [
            mirror_painting.texture_center.x,
            mirror_painting.texture_center.y,
          ];
        }
        updates.push('mirror painting');
      }
      if (lock_alpha !== undefined) {
        setBarItemValue('lock_alpha', lock_alpha);
        getRuntimePainter().lock_alpha = lock_alpha;
        updates.push('alpha lock');
      }
      if (pixel_perfect !== undefined) {
        setBarItemValue('pixel_perfect_drawing', pixel_perfect);
        updates.push('pixel-perfect drawing');
      }
      if (color_erase_mode !== undefined) {
        setBarItemValue('color_erase_mode', color_erase_mode);
        getRuntimePainter().erase_mode = color_erase_mode;
        updates.push('color erase mode');
      }
      if (paint_side_restrict !== undefined) {
        setBlockbenchSetting('paint_side_restrict', paint_side_restrict);
        updates.push('paint-side restriction');
      }
      if (brush_opacity_modifier !== undefined) {
        setBlockbenchSetting('brush_opacity_modifier', brush_opacity_modifier);
        updates.push('brush opacity modifier');
      }
      if (brush_size_modifier !== undefined) {
        setBlockbenchSetting('brush_size_modifier', brush_size_modifier);
        updates.push('brush size modifier');
      }
      if (paint_with_stylus_only !== undefined) {
        setBlockbenchSetting('paint_with_stylus_only', paint_with_stylus_only);
        updates.push('stylus-only painting');
      }
      if (pick_color_opacity !== undefined) {
        setBlockbenchSetting('pick_color_opacity', pick_color_opacity);
        updates.push('color-picker opacity');
      }
      if (pick_combined_color !== undefined) {
        setBlockbenchSetting('pick_combined_color', pick_combined_color);
        updates.push('combined color picking');
      }
      return updates.length
        ? 'Updated ' + updates.join(', ') + '.'
        : 'No paint settings were supplied.';
    },
  }),

  defineTool({
    name: 'paint_with_brush',
    description:
      'Paints on textures using the brush tool with customizable settings.',
    annotations: {
      title: 'Paint with Brush',
      destructiveHint: true,
    },
    parameters: paintWithBrushParameters,
    status: STATUS_EXPERIMENTAL,
    async execute(
      {texture_id, coordinates, brush_settings, connect_strokes},
      context,
    ) {
      const texture = getAndActivateTexture(texture_id);
      for (const coordinate of coordinates) {
        assertTexturePoint(texture, coordinate, 'Brush coordinate');
      }
      const size = brush_settings?.size ?? 1;
      const opacity = brush_settings?.opacity ?? 255;
      const softness = brush_settings?.softness ?? 0;
      const shape = brush_settings?.shape ?? 'square';
      const color = brush_settings?.color ?? '#000000';
      const blendMode = brush_settings?.blend_mode ?? 'default';
      setBarItemValue('slider_brush_size', size);
      setBarItemValue('slider_brush_opacity', opacity);
      setBarItemValue('slider_brush_softness', softness);
      setBarItemValue('brush_shape', shape);
      setBarItemValue('blend_mode', blendMode);
      setPaintColor(color);
      const points = mirroredPoints(
        texture,
        rasterStroke(coordinates, connect_strokes),
      );
      const brushColor = paintColor(color);
      editTextureWithUndo(
        context.project!,
        texture,
        'Paint with brush',
        canvas => {
          const ctx = canvas.getContext('2d');
          if (!ctx)
            throw new Error('Blockbench could not open the texture canvas.');
          paintDabs(
            texture,
            ctx,
            points,
            size,
            softness,
            shape,
            (base, localOpacity) =>
              blendPaintPixel(
                base,
                brushColor,
                (opacity / 255) * localOpacity,
                blendMode,
              ),
          );
        },
        true,
      );
      Canvas.updateAll();
      return (
        'Painted along ' +
        coordinates.length +
        ' stroke point' +
        (coordinates.length === 1 ? '' : 's') +
        ' on texture "' +
        texture.name +
        '".'
      );
    },
  }),

  defineTool({
    name: 'create_brush_preset',
    description: 'Creates a custom brush preset with specified settings.',
    project: 'none',
    annotations: {
      title: 'Create Brush Preset',
      destructiveHint: true,
    },
    parameters: createBrushPresetParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({
      name,
      size,
      opacity,
      softness,
      shape,
      color,
      blend_mode,
      pixel_perfect,
    }) {
      const memory = getRuntimeStateMemory();
      const stored = memory.get('brush_presets');
      const presets = Array.isArray(stored)
        ? ([...stored] as BrushPreset[])
        : [];
      if (presets.some(preset => preset.name === name)) {
        throw new Error('A brush preset named "' + name + '" already exists.');
      }
      const preset: BrushPreset = {
        name,
        size,
        opacity,
        softness,
        shape,
        color,
        blend_mode,
        pixel_perfect,
      };
      presets.push(preset);
      memory.set('brush_presets', presets);
      memory.save('brush_presets');
      return 'Created brush preset "' + name + '".';
    },
  }),

  defineTool({
    name: 'load_brush_preset',
    description: 'Loads and applies a brush preset by name.',
    project: 'none',
    annotations: {
      title: 'Load Brush Preset',
      destructiveHint: true,
    },
    parameters: loadBrushPresetParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({preset_name}) {
      const stored = getRuntimeStateMemory().get('brush_presets');
      const presets = Array.isArray(stored)
        ? (stored as BrushPreset[]).filter(
            preset => preset.name === preset_name,
          )
        : [];
      if (presets.length > 1) {
        throw new Error(
          'Brush preset name "' +
            preset_name +
            '" is ambiguous (' +
            presets.length +
            ' matches). Rename or remove duplicate presets first.',
        );
      }
      const preset = presets[0];
      if (!preset)
        throw new Error('Brush preset "' + preset_name + '" was not found.');
      Painter.loadBrushPreset(preset);
      return 'Loaded brush preset "' + preset_name + '".';
    },
  }),

  defineTool({
    name: 'texture_selection',
    description:
      'Creates, modifies, or manipulates texture selections for painting.',
    annotations: {
      title: 'Texture Selection',
      destructiveHint: true,
    },
    parameters: textureSelectionParameters,
    status: STATUS_EXPERIMENTAL,
    async execute({action, texture_id, coordinates, radius, mode}) {
      const texture = resolveTexture(texture_id);
      const {width, height} = texture;
      editTextureSelection(texture, current => {
        switch (action) {
          case 'select_rectangle':
          case 'select_ellipse': {
            if (!coordinates) {
              const shape =
                action === 'select_rectangle' ? 'Rectangle' : 'Ellipse';
              throw new Error(`${shape} selection requires coordinates.`);
            }
            const {x1, y1, x2, y2} = coordinates;
            const draw =
              action === 'select_rectangle'
                ? rectangleSelectionMask
                : ellipseSelectionMask;
            return combineSelectionMasks(
              current,
              draw(width, height, x1, y1, x2, y2),
              mode,
            );
          }
          case 'select_all':
            return new Uint8Array(width * height).fill(1);
          case 'clear_selection':
            return new Uint8Array(width * height);
          case 'invert_selection':
            return invertSelectionMask(current);
          case 'expand_selection':
          case 'contract_selection': {
            const expand = action === 'expand_selection';
            if (radius === undefined) {
              throw new Error(
                `${expand ? 'Expand' : 'Contract'} selection requires a radius.`,
              );
            }
            return resizeSelectionMask(current, width, height, radius, expand);
          }
        }
      });
      return `Applied ${action} to texture "${texture.name}".`;
    },
  }),

  defineTool({
    name: 'texture_layer_management',
    description: 'Creates, manages, and manipulates texture layers.',
    annotations: {
      title: 'Texture Layer Management',
      destructiveHint: true,
    },
    parameters: textureLayerManagementParameters,
    status: STATUS_EXPERIMENTAL,
    async execute(args, context) {
      return manageTextureLayer(context.project!, args);
    },
  }),
];

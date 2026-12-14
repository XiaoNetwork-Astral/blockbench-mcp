import {z} from 'zod';
import {defineTool, type ToolDefinition} from '@/lib/factories';

function formatSummary(format: ModelFormat, active: boolean) {
  const features: Record<string, boolean> = {};
  const requiresProject: string[] = [];
  for (const [key, property] of Object.entries(ModelFormat.properties)) {
    if (property.type !== 'boolean') continue;
    // Some getters read format-specific project state, such as the Java template.
    if (!active && Object.getOwnPropertyDescriptor(format, key)?.get) {
      requiresProject.push(key);
      continue;
    }
    features[key] = Boolean(Reflect.get(format, key));
  }
  return {
    id: format.id,
    name: format.name,
    features,
    ...(requiresProject.length && {requires_active_project: requiresProject}),
    model_codec: format.codec?.id ?? null,
    animation_codec: format.animation_codec?.id ?? null,
  };
}

export const capabilityTools: ToolDefinition[] = [
  defineTool({
    name: 'inspect_capabilities',
    description:
      "Reports the running Blockbench version, installed model formats and their actual feature flags (meshes, splines, armatures, controllers, UV, materials and more), plus available editor modes. With a project open, current_format identifies the visible tab's capabilities.",
    annotations: {title: 'Inspect Capabilities', readOnlyHint: true},
    project: 'none',
    parameters: z.object({format_id: z.string().min(1).optional()}).strict(),
    status: 'stable',
    async execute({format_id}) {
      if (format_id && !Object.hasOwn(Formats, format_id))
        throw new Error(`Format "${format_id}" is not installed.`);
      const formats = format_id ? [Formats[format_id]] : Object.values(Formats);
      const current = typeof Project === 'object' && Project ? Format : null;
      return JSON.stringify({
        version: Blockbench.version,
        current_format: current?.id ?? null,
        formats: formats.map(format =>
          formatSummary(format, format === current),
        ),
        modes: Object.keys(Modes.options),
      });
    },
  }),
];

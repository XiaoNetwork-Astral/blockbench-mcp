import {z} from 'zod';
import {defineTool, type ToolDefinition} from '@/lib/factories';
import {findElementOrThrow, findGroupOrThrow} from '@/lib/util';
import {STATUS_EXPERIMENTAL} from '@/lib/constants';
import {configureNativeIK} from '@/src/blockbench/ik';
import {
  collectOutlinerSubtree,
  finishCreatedOutlinerEdit,
  resolveOutlinerParentOrThrow,
  rollbackCreatedOutlinerEdit,
} from '@/lib/modelSafety';
import {vec3, axisEnum} from '@/lib/zodObjects';

export const boneRiggingParameters = z
  .object({
    action: z
      .enum([
        'create',
        'parent',
        'unparent',
        'delete',
        'rename',
        'set_pivot',
        'set_ik',
        'mirror',
      ])
      .describe('Action to perform on the bone structure.'),
    bone_data: z
      .object({
        name: z
          .string()
          .min(1)
          .describe(
            'UUID or unique name of the bone; for set_ik, identify the native null object controller.',
          ),
        parent: z
          .string()
          .min(1)
          .optional()
          .describe(
            'Target parent UUID or unique name. Creating defaults to root, mirroring defaults to the original parent, and only the parent action requires this field.',
          ),
        new_name: z
          .string()
          .min(1)
          .optional()
          .describe('Required replacement name for the rename action.'),
        origin: vec3('Pivot point of the bone.').optional(),
        rotation: vec3('Initial rotation of the bone.').optional(),
        children: z
          .array(z.string().min(1))
          .optional()
          .describe(
            'UUIDs or unique names of existing nodes to move into a newly created bone.',
          ),
        ik_enabled: z
          .boolean()
          .optional()
          .describe(
            'Enable native IK on the null object controller. Disabling clears its native ik_target.',
          ),
        ik_source: z
          .string()
          .optional()
          .describe(
            "Root bone UUID or unique name of the IK chain. Empty uses the controller's parent as the exclusive chain root.",
          ),
        ik_target: z
          .string()
          .optional()
          .describe('Target bone UUID or unique name for the IK chain.'),
        lock_ik_target_rotation: z
          .boolean()
          .optional()
          .describe("Preserve the endpoint's world orientation during IK."),
        target_position: vec3(
          'Controller position; interpreted using position_space.',
        ).optional(),
        position_space: z
          .enum(['native', 'world'])
          .default('native')
          .describe(
            "Native stored position, or a world position converted through the controller's current parent.",
          ),
        mirror_axis: axisEnum
          .optional()
          .describe('Axis to mirror the bone across.'),
      })
      .describe('Bone configuration data.'),
  })
  .superRefine(({action, bone_data}, ctx) => {
    if (action === 'parent' && !bone_data.parent) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bone_data', 'parent'],
        message:
          'parent is required for the parent action. Use the literal "root" for the root level.',
      });
    }
    if (action === 'rename' && !bone_data.new_name) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bone_data', 'new_name'],
        message: 'new_name is required for the rename action.',
      });
    }
    if (action === 'set_pivot' && !bone_data.origin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bone_data', 'origin'],
        message: 'origin is required for the set_pivot action.',
      });
    }
  });

export const boneRiggingTool: ToolDefinition = defineTool({
  name: 'bone_rigging',
  description:
    'Creates and manipulates the bone structure (rig) of a model for animation.',
  annotations: {
    title: 'Bone Rigging',
    destructiveHint: true,
  },
  parameters: boneRiggingParameters,
  status: STATUS_EXPERIMENTAL,
  async execute({action, bone_data}) {
    switch (action) {
      case 'create': {
        if (
          bone_data.ik_enabled ||
          bone_data.ik_target ||
          bone_data.ik_source
        ) {
          throw new Error(
            'Native IK belongs to a null_object controller. Create the bone normally, then configure the controller with set_ik.',
          );
        }
        const parent = resolveOutlinerParentOrThrow(
          bone_data.parent ?? 'root',
          'group',
        );
        const children: Array<OutlinerElement | Group> = [
          ...new Map<string, OutlinerElement | Group>(
            ((bone_data.children ?? []) as string[]).map(
              (reference: string) => {
                const child = findElementOrThrow(reference);
                return [child.uuid, child] as const;
              },
            ),
          ).values(),
        ];
        for (const child of children) {
          if (
            parent !== 'root' &&
            (parent === child ||
              parent.isChildOf(child, Number.POSITIVE_INFINITY))
          ) {
            throw new Error(
              `Cannot create a bone under "${parent.name}" while also moving its ancestor ` +
                `"${child.name}" into that bone.`,
            );
          }
        }
        const movedState = collectOutlinerSubtree(children);
        Undo.initEdit({
          outliner: true,
          elements: movedState.elements,
          groups: movedState.groups,
          collections: [],
        });
        let group: Group | undefined;
        try {
          group = new Group({
            name: bone_data.name,
            origin: (bone_data.origin ?? [0, 0, 0]) as ArrayVector3,
            rotation: (bone_data.rotation ?? [0, 0, 0]) as ArrayVector3,
          })
            .addTo(parent)
            .init();
          for (const child of children) child.addTo(group);
        } catch (error) {
          if (group) rollbackCreatedOutlinerEdit([group]);
          throw error;
        }
        finishCreatedOutlinerEdit(`Bone rigging: ${action}`, [group]);
        Canvas.updateAll();
        return `Created bone "${group.name}" with UUID ${group.uuid}`;
      }
      case 'parent': {
        const child = findGroupOrThrow(bone_data.name);
        const parent = resolveOutlinerParentOrThrow(bone_data.parent!, 'group');
        if (
          parent !== 'root' &&
          (parent === child ||
            parent.isChildOf(child, Number.POSITIVE_INFINITY))
        ) {
          throw new Error(
            `Cannot parent "${child.name}" to itself or one of its descendants.`,
          );
        }
        const state = collectOutlinerSubtree([child]);
        Undo.initEdit({...state, outliner: true, collections: []});
        child.addTo(parent);
        Undo.finishEdit(`Bone rigging: ${action}`, {
          ...state,
          outliner: true,
          collections: [],
        });
        Canvas.updateAll();
        return `Parented "${child.name}" to "${bone_data.parent}"`;
      }
      case 'unparent': {
        const bone = findGroupOrThrow(bone_data.name);
        const state = collectOutlinerSubtree([bone]);
        Undo.initEdit({...state, outliner: true, collections: []});
        bone.addTo('root');
        Undo.finishEdit(`Bone rigging: ${action}`, {
          ...state,
          outliner: true,
          collections: [],
        });
        Canvas.updateAll();
        return `Unparented "${bone.name}" to root`;
      }
      case 'delete': {
        const bone = findGroupOrThrow(bone_data.name);
        const state = collectOutlinerSubtree([bone]);
        Undo.initEdit({...state, outliner: true, collections: []});
        bone.remove(false);
        state.elements.length = 0;
        state.groups.length = 0;
        Undo.finishEdit(`Bone rigging: ${action}`, {
          ...state,
          outliner: true,
          collections: [],
        });
        Canvas.updateAll();
        return `Deleted bone "${bone_data.name}"`;
      }
      case 'rename': {
        const bone = findGroupOrThrow(bone_data.name);
        Undo.initEdit({groups: [bone], outliner: true, collections: []});
        bone.name = bone_data.new_name!;
        Undo.finishEdit(`Bone rigging: ${action}`, {
          groups: [bone],
          outliner: true,
          collections: [],
        });
        Canvas.updateAll();
        return `Renamed bone to "${bone.name}"`;
      }
      case 'set_pivot': {
        const bone = findGroupOrThrow(bone_data.name);
        const state = collectOutlinerSubtree([bone]);
        Undo.initEdit({...state, outliner: true, collections: []});
        bone.transferOrigin(bone_data.origin! as ArrayVector3);
        Undo.finishEdit(`Bone rigging: ${action}`, {
          ...state,
          outliner: true,
          collections: [],
        });
        Canvas.updateAll();
        return `Set pivot point for "${bone.name}"`;
      }
      case 'set_ik': {
        return JSON.stringify(configureNativeIK(bone_data));
      }
      case 'mirror': {
        const bone = findGroupOrThrow(bone_data.name);
        const parent = bone_data.parent
          ? resolveOutlinerParentOrThrow(bone_data.parent, 'group')
          : bone.parent;
        const axis = bone_data.mirror_axis || 'x';
        const axisIndex = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
        Undo.initEdit({
          outliner: true,
          elements: [],
          groups: [],
          collections: [],
        });
        let mirroredBone: Group | undefined;
        try {
          mirroredBone = bone.duplicate();
          mirroredBone.addTo(parent);
          mirroredBone.origin[axisIndex] *= -1;
          mirroredBone.name = bone.name.includes('left')
            ? bone.name.replace('left', 'right')
            : bone.name.includes('right')
              ? bone.name.replace('right', 'left')
              : `${bone.name}_mirrored`;
        } catch (error) {
          if (mirroredBone) rollbackCreatedOutlinerEdit([mirroredBone]);
          throw error;
        }
        finishCreatedOutlinerEdit(`Bone rigging: ${action}`, [mirroredBone]);
        Canvas.updateAll();
        return `Mirrored bone "${bone.name}" across ${axis} axis as "${mirroredBone.name}"`;
      }
    }
    throw new Error(`Unsupported bone rigging action: ${String(action)}`);
  },
});

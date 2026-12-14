import {z} from 'zod';
import type {McpServer} from '@modelcontextprotocol/server';
import hytaleModelCreation from '../../prompts/hytale_model_creation.md' with {type: 'text'};
import hytaleAnimationWorkflow from '../../prompts/hytale_animation_workflow.md' with {type: 'text'};
import hytaleAttachments from '../../prompts/hytale_attachments.md' with {type: 'text'};

const modelArgs = z.object({
  format_type: z
    .enum(['character', 'prop', 'both'])
    .describe('Which format type to focus on')
    .optional()
    .default('both'),
});
const animationArgs = z.object({
  animation_type: z
    .enum(['walk', 'idle', 'attack', 'general'])
    .describe('Type of animation to focus on')
    .optional()
    .default('general'),
});
const attachmentArgs = z.object({});

function textPrompt(text: string) {
  return {
    messages: [{role: 'user' as const, content: {type: 'text' as const, text}}],
  };
}

export function registerHytalePrompts(server: McpServer) {
  server.registerPrompt(
    'hytale_model_creation',
    {
      title: 'Hytale Model Creation Guide',
      description:
        'Optional Hytale format and feature reference for character and prop models.',
      argsSchema: modelArgs,
    },
    async ({format_type}) => {
      const baseGuide = hytaleModelCreation;

      let additionalInfo = '';
      if (format_type === 'character') {
        additionalInfo = `
## Optional Character Context

Optional character format reference (64px block size):

Character formats support bone hierarchies, animation channels, and attachments.

Possible bone names and hierarchy:
\`\`\`
root
├── body
│   ├── head
│   │   └── [face details]
│   ├── arm_left
│   │   └── hand_left
│   ├── arm_right
│   │   └── hand_right
│   ├── leg_left
│   │   └── foot_left
│   └── leg_right
│       └── foot_right
└── [accessories]
\`\`\`
`;
      } else if (format_type === 'prop') {
        additionalInfo = `
## Optional Prop Context

Optional prop format reference (32px block size):

Prop models can use simple or detailed hierarchies, depending on the asset.
`;
      }

      return textPrompt(baseGuide + additionalInfo);
    },
  );

  server.registerPrompt(
    'hytale_animation_workflow',
    {
      title: 'Hytale Animation Workflow',
      description:
        'Optional Hytale animation reference for timing, channels, interpolation, and loop modes.',
      argsSchema: animationArgs,
    },
    async ({animation_type}) => {
      const baseGuide = hytaleAnimationWorkflow;

      let specificTips = '';
      if (animation_type === 'walk') {
        specificTips = `
## Optional Walk Cycle Example

At 60 FPS, a one-second loop can place poses at 0, 15, 30, 45, and 60 frames. These times and the use of \`smooth\` interpolation are examples; choose timing and channels for the requested animation.
`;
      } else if (animation_type === 'idle') {
        specificTips = `
## Optional Idle Animation Example

An idle animation may use a 2–3 second loop and small chest scale or head rotation changes. These are optional example values and channels.
`;
      } else if (animation_type === 'attack') {
        specificTips = `
## Optional Attack Animation Example

An attack animation may use a 0.5–1 second duration, with different timing or interpolation for anticipation, motion, and recovery. This is an example, not a required style or timing.
`;
      }

      return textPrompt(baseGuide + specificTips);
    },
  );

  server.registerPrompt(
    'hytale_attachments',
    {
      title: 'Hytale Attachments System',
      description:
        'Optional Hytale attachment reference for collections and piece bones.',
      argsSchema: attachmentArgs,
    },
    async () => {
      return textPrompt(hytaleAttachments);
    },
  );
}

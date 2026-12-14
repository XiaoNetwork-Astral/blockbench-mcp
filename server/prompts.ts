import {z} from 'zod';
import type {McpServer} from '@modelcontextprotocol/server';
import {registerHytalePrompts} from '@/server/prompts/hytale';
import javaBlock from '../prompts/java_block.md' with {type: 'text'};
import bedrockBlock from '../prompts/bedrock_block.md' with {type: 'text'};
import modelCreationImport from '../prompts/model_creation_import.md' with {type: 'text'};
import modelCreationIncremental from '../prompts/model_creation_incremental.md' with {type: 'text'};

const generalModelReference =
  '# Blockbench model creation reference\n\n' +
  'Tools operate on the visible Blockbench project tab. Use inspect_capabilities to check ' +
  'available formats and features, and list_outline to inspect the current model. ' +
  'Choose import_model when importing model data suits the request.';

const modelStrategyArgs = z.object({
  format: z.enum(['java_block', 'bedrock']).optional(),
  approach: z.enum(['incremental', 'import']).optional(),
});

export function registerPromptsOnServer(
  server: McpServer,
  hytaleEnabled: boolean,
): void {
  if (hytaleEnabled) registerHytalePrompts(server);
  server.registerPrompt(
    'model_creation_strategy',
    {
      title: 'Model Creation Strategy',
      description:
        'Optional Blockbench modeling reference. Format constraints and example approaches are included only when requested.',
      argsSchema: modelStrategyArgs,
    },
    async ({format, approach}) => {
      const result: string[] = [];
      if (format === 'java_block') result.push(javaBlock);
      if (format === 'bedrock') result.push(bedrockBlock);
      if (approach === 'incremental') result.push(modelCreationIncremental);
      if (approach === 'import') result.push(modelCreationImport);
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: result.join('\n\n') || generalModelReference,
            },
          },
        ],
      };
    },
  );
}

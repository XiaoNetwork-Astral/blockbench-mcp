import {z} from 'zod';
import type {StatusType} from '@/types';
import {
  ResourceTemplate,
  type McpServer,
  type CallToolResult,
} from '@modelcontextprotocol/server';
import {assertProjectMayBeMutated} from '@/lib/projectAccess';
import {auditManager, type AuditOperationHandle} from '@/lib/audit';
import {withUndoRollback} from '@/lib/undoSafety';
import {getVisibleProject} from '@/src/blockbench/projects';
import {runMutation} from '@/src/runtime/mutationQueue';

/**
 * Declarative tool spec for documentation and registration.
 * Contains everything except the `execute` implementation.
 */
export interface ToolSpec<T extends z.ZodObject = z.ZodObject> {
  name: string;
  description: string;
  /** Whether the tool needs the visible Blockbench project. Defaults to required. */
  project?: 'required' | 'optional' | 'none';
  /** Set false for project navigation or metadata changes that remain available while locked. */
  writableProject?: boolean;
  annotations?: {
    title?: string;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    readOnlyHint?: boolean;
    openWorldHint?: boolean;
  };
  parameters: T;
  outputSchema?: z.ZodObject;
  status: StatusType;
}

export interface ToolContext {
  /** Project visible when this invocation began. */
  project: ModelProject | null;
  /** For synchronous edits that resume after an asynchronous load. */
  audit?: AuditOperationHandle;
}

type ToolResult = string | CallToolResult;

/** One typed definition drives execution, discovery, and documentation. */
export interface ToolDefinition extends ToolSpec {
  execute(
    args: Record<string, unknown>,
    context: ToolContext,
  ): Promise<ToolResult>;
}

export function defineTool<T extends z.ZodObject>(
  definition: ToolSpec<T> & {
    execute: (args: z.infer<T>, context: ToolContext) => Promise<ToolResult>;
  },
): ToolDefinition {
  return definition;
}

/** Tool definitions shared by registration and the audit panel. */
export const tools: Record<string, ToolDefinition> = Object.create(null);

function normalizeToolResult(result: ToolResult): CallToolResult {
  if (typeof result === 'string') {
    return {
      content: [{type: 'text', text: result}],
    };
  }
  return result;
}

async function invokeTool(
  toolDef: ToolDefinition,
  args: Record<string, unknown>,
): Promise<CallToolResult> {
  const readOnly = toolDef.annotations?.readOnlyHint === true;
  const project = toolDef.project === 'none' ? null : getVisibleProject();
  if ((toolDef.project ?? 'required') === 'required' && !project) {
    throw new Error(
      `Tool "${toolDef.name}" requires an open Blockbench project.`,
    );
  }

  const execute = async (): Promise<CallToolResult> => {
    if (
      !readOnly &&
      toolDef.project !== 'none' &&
      getVisibleProject() !== project
    ) {
      throw new Error(
        `The visible Blockbench tab changed before tool "${toolDef.name}" could run. ` +
          'No changes were made; call the tool again for the tab that is visible now.',
      );
    }

    let handle: ReturnType<typeof auditManager.beginMcpOperation> | undefined;
    try {
      handle = auditManager.beginMcpOperation({
        toolName: toolDef.name,
        title: toolDef.annotations?.title ?? toolDef.description,
        args,
        readOnly,
      });
      if (!readOnly && toolDef.writableProject !== false && project) {
        assertProjectMayBeMutated(project, toolDef.name);
      }
      const invoke = async () =>
        toolDef.execute(args, {project, audit: handle});
      const result = readOnly
        ? await invoke()
        : await withUndoRollback(() =>
            auditManager.recordEdits(handle, invoke),
          );
      if (handle) auditManager.finishMcpOperation(handle, result);
      return normalizeToolResult(result);
    } catch (error) {
      if (handle) auditManager.finishMcpOperation(handle, undefined, error);
      throw error;
    }
  };

  return readOnly ? execute() : runMutation(execute);
}

export function registerToolOnServer(
  server: McpServer,
  toolDef: ToolDefinition,
): void {
  const {name} = toolDef;
  server.registerTool(
    name,
    {
      title: toolDef.annotations?.title ?? toolDef.description,
      description: toolDef.description,
      inputSchema: toolDef.parameters,
      outputSchema: toolDef.outputSchema,
      annotations: toolDef.annotations,
    },
    args => invokeTool(toolDef, args),
  );
}

/** Store one catalog entry for registration on each stateless request server. */
export function createTool(tool: ToolDefinition) {
  const {name} = tool;
  if (Object.hasOwn(tools, name)) {
    throw new Error(`Tool with name "${name}" already exists.`);
  }
  tools[name] = tool;
  return tool;
}

/**
 * Registers the declarative tool catalog on one stateless request server.
 */
export function registerToolsOnServer(server: McpServer) {
  for (const toolDef of Object.values(tools)) {
    registerToolOnServer(server, toolDef);
  }
}

/**
 * Resource definition storage for dynamic server reconstruction
 */
interface ResourceDefinition {
  uriTemplate: string;
  title?: string;
  description: string;
  listCallback?: () => Promise<{
    resources: Array<{
      uri: string;
      name: string;
      description?: string;
      mimeType?: string;
    }>;
  }>;
  readCallback: (
    uri: URL,
    variables: Record<string, string>,
  ) => Promise<{
    contents: Array<
      | {uri: string; text: string; mimeType?: string}
      | {uri: string; blob: string; mimeType?: string}
    >;
  }>;
}

const resourceDefinitions: Record<string, ResourceDefinition> =
  Object.create(null);

function registerResourceDefinition(
  server: McpServer,
  name: string,
  definition: ResourceDefinition,
): void {
  server.registerResource(
    name,
    new ResourceTemplate(definition.uriTemplate, {
      list: definition.listCallback,
    }),
    {title: definition.title, description: definition.description},
    (uri, variables) =>
      definition.readCallback(
        uri,
        Object.fromEntries(
          Object.entries(variables).map(([key, value]) => [
            key,
            Array.isArray(value) ? (value[0] ?? '') : value,
          ]),
        ),
      ),
  );
}

export function createResource(name: string, config: ResourceDefinition) {
  if (Object.hasOwn(resourceDefinitions, name)) {
    throw new Error(`Resource with name "${name}" already exists.`);
  }
  resourceDefinitions[name] = config;
}

/**
 * Registers the declarative resource catalog on one stateless request server.
 */
export function registerResourcesOnServer(server: McpServer) {
  for (const [name, resourceDef] of Object.entries(resourceDefinitions)) {
    registerResourceDefinition(server, name, resourceDef);
  }
}

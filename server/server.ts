import {VERSION} from '@/lib/constants';
import {McpServer} from '@modelcontextprotocol/server';

const MCP_INSTRUCTIONS =
  'Project-scoped tools operate on the Blockbench tab visible when each call begins. ' +
  'list_projects reports open tabs; select_project selects a tab by exact UUID, exact save path, or unique exact name. ' +
  'Each tool accepts its operation-specific inputs directly. ' +
  'Creating groups and geometry defaults to the Outliner root unless a parent is supplied; duplication defaults to the original parent; ' +
  'reparent_element requires an explicit destination. ' +
  'Read-only projects allow inspection and navigation but block model edits. ' +
  'Hytale tools appear when the Hytale plugin is enabled. YSM tools are listed even before a workspace is configured.';

export function createServer() {
  return new McpServer(
    {
      name: 'Blockbench MCP',
      version: VERSION,
    },
    {instructions: MCP_INSTRUCTIONS},
  );
}

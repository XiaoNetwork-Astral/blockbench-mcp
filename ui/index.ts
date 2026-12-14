import type {ToolDefinition} from '@/lib/factories';
import {statusBarSetup, statusBarTeardown} from '@/ui/statusBar';
import {auditPanelSetup, auditPanelTeardown} from '@/ui/auditPanel';

export function uiSetup({
  tools,
}: {
  tools: Readonly<Record<string, Pick<ToolDefinition, 'name' | 'description'>>>;
}): void {
  statusBarSetup();
  auditPanelSetup(tools);
}

export function uiTeardown(): void {
  auditPanelTeardown();
  statusBarTeardown();
}

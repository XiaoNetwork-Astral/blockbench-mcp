import {afterEach, describe, expect, test} from 'bun:test';
import {Client, InMemoryTransport} from '@modelcontextprotocol/client';
import {McpServer} from '@modelcontextprotocol/server';
import {registerPromptsOnServer} from '@/server/prompts';

const connections: Array<{client: Client; server: McpServer}> = [];

afterEach(async () => {
  for (const {client, server} of connections.splice(0)) {
    await client.close();
    await server.close();
  }
});

async function connectPrompts(hytaleEnabled = false): Promise<Client> {
  const server = new McpServer({name: 'prompt-test', version: '1'});
  registerPromptsOnServer(server, hytaleEnabled);
  const client = new Client({name: 'prompt-test-client', version: '1'});
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  connections.push({client, server});
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  return client;
}

async function promptText(
  client: Client,
  name: string,
  args: Record<string, string> = {},
): Promise<string> {
  const result = await client.getPrompt({name, arguments: args});
  return result.messages
    .map(message => message.content)
    .filter(
      (content): content is {type: 'text'; text: string} =>
        content.type === 'text',
    )
    .map(content => content.text)
    .join('\n');
}

describe('registered prompts', () => {
  test('model strategy has optional arguments and a nonempty neutral default', async () => {
    const client = await connectPrompts();
    const listing = await client.listPrompts();
    expect(listing.prompts.map(({name}) => name)).toContain(
      'model_creation_strategy',
    );

    const text = await promptText(client, 'model_creation_strategy');
    expect(text.trim().length).toBeGreaterThan(0);
    expect(text).toContain('visible Blockbench project tab');
    expect(text).toContain('inspect_capabilities');
    expect(text).toContain('list_outline');
    expect(text).toContain('import_model');
    expect(text).not.toContain('Incremental modeling example');
  });

  test('format and approach selections return their matching references', async () => {
    const client = await connectPrompts();
    expect(
      await promptText(client, 'model_creation_strategy', {
        format: 'java_block',
      }),
    ).toContain('22.5 degree steps');
    expect(
      await promptText(client, 'model_creation_strategy', {format: 'bedrock'}),
    ).toContain('30 pixels');
    expect(
      await promptText(client, 'model_creation_strategy', {
        approach: 'incremental',
      }),
    ).toContain('Optional incremental modeling example');
    expect(
      await promptText(client, 'model_creation_strategy', {approach: 'import'}),
    ).toContain('Optional model import reference');
  });

  test('Hytale references register when the plugin is installed and return content', async () => {
    const client = await connectPrompts(true);
    const names = (await client.listPrompts()).prompts.map(({name}) => name);
    expect(names).toEqual([
      'hytale_model_creation',
      'hytale_animation_workflow',
      'hytale_attachments',
      'model_creation_strategy',
    ]);
    for (const name of names.slice(0, 3)) {
      expect((await promptText(client, name)).trim().length).toBeGreaterThan(0);
    }
    expect(
      await promptText(client, 'hytale_animation_workflow', {
        animation_type: 'walk',
      }),
    ).toContain('Optional Walk Cycle Example');
    expect(
      await promptText(client, 'hytale_model_creation', {
        format_type: 'character',
      }),
    ).toContain('64px block size');
    expect(
      await promptText(client, 'hytale_model_creation', {format_type: 'prop'}),
    ).toContain('32px block size');
    const disabled = await connectPrompts(false);
    expect(
      (await disabled.listPrompts()).prompts.map(({name}) => name),
    ).toEqual(['model_creation_strategy']);
    expect((await client.listPrompts()).prompts.map(({name}) => name)).toEqual(
      names,
    );
  });
});

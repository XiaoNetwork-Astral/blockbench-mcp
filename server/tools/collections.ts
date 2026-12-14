import {defineTool, type ToolDefinition} from '@/lib/factories';
import {findElementOrThrow} from '@/lib/util';
import {STATUS_STABLE} from '@/lib/constants';
import {elementIdSchema} from '@/lib/zodObjects';
import {getElementType} from '@/src/blockbench/elementProperties';
import {z} from 'zod';

export const listCollectionsParameters = z.object({
  include_members: z.boolean().optional().default(true),
});

export const editCollectionParameters = z.object({
  operation: z.enum(['create', 'update', 'remove']),
  collection: z
    .string()
    .optional()
    .describe(
      'Collection UUID or unique name. Required for update and remove.',
    ),
  name: z.string().min(1).optional(),
  members: z
    .array(elementIdSchema)
    .optional()
    .describe(
      'Replacement member UUIDs or unique names. An empty array clears membership.',
    ),
});

export const collectionTools: ToolDefinition[] = [
  defineTool({
    name: 'list_collections',
    description:
      'Lists Blockbench Collections, which organize elements independently from the Outliner and bone hierarchy.',
    annotations: {title: 'List Collections', readOnlyHint: true},
    parameters: listCollectionsParameters,
    status: STATUS_STABLE,
    async execute({include_members}) {
      return JSON.stringify(
        {
          count: Collection.all.length,
          collections: Collection.all.map(collection =>
            describeCollection(collection, include_members),
          ),
        },
        null,
        2,
      );
    },
  }),

  defineTool({
    name: 'edit_collection',
    description:
      'Creates, renames, replaces the members of, or removes one editor-only Collection without changing Outliner parents or bones.',
    annotations: {title: 'Edit Collection', destructiveHint: true},
    parameters: editCollectionParameters,
    status: STATUS_STABLE,
    async execute({operation, collection: reference, name, members}) {
      if (operation === 'create') {
        if (!name) throw new Error('Creating a Collection requires name.');
        const resolvedMembers = collectionMembers(members ?? []);
        Undo.initEdit({collections: []});
        const collection = new Collection({
          name,
          children: resolvedMembers.map(member => member.uuid),
        }).add();
        Undo.finishEdit('Agent created collection', {
          collections: [collection],
        });
        return JSON.stringify(describeCollection(collection), null, 2);
      }
      if (!reference) {
        throw new Error(
          `${operation} requires a Collection UUID or unique name.`,
        );
      }
      const collection = findCollectionOrThrow(reference);
      if (operation === 'remove') {
        Undo.initEdit({collections: [collection]});
        Collection.all.splice(Collection.all.indexOf(collection), 1);
        Undo.finishEdit('Agent removed collection');
        return JSON.stringify(
          {
            removed: {uuid: collection.uuid, name: collection.name},
          },
          null,
          2,
        );
      }
      Undo.initEdit({collections: [collection]});
      if (name !== undefined) collection.name = name;
      if (members !== undefined) {
        collection.children.splice(
          0,
          collection.children.length,
          ...collectionMembers(members).map(member => member.uuid),
        );
      }
      (
        collection as Collection & {
          saved: boolean;
        }
      ).saved = false;
      Undo.finishEdit('Agent edited collection', {collections: [collection]});
      return JSON.stringify(describeCollection(collection), null, 2);
    },
  }),
];

function findCollectionOrThrow(reference: string): Collection {
  const byUuid = Collection.all.filter(
    collection => collection.uuid === reference,
  );
  if (byUuid.length === 1) return byUuid[0];
  if (byUuid.length > 1) {
    throw new Error(
      `Collection UUID "${reference}" is duplicated (${byUuid.length} matches).`,
    );
  }
  const byName = Collection.all.filter(
    collection => collection.name === reference,
  );
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) {
    throw new Error(
      `Collection name "${reference}" is ambiguous. Use an exact UUID from list_collections.`,
    );
  }
  throw new Error(
    `Collection "${reference}" not found. Use list_collections first.`,
  );
}

function collectionMembers(references: string[]): OutlinerNode[] {
  return Array.from(
    new Set(references.map(reference => findElementOrThrow(reference))),
  );
}

function describeCollection(collection: Collection, includeMembers = true) {
  const members = collection.getChildren();
  return {
    uuid: collection.uuid,
    name: collection.name,
    member_count: members.length,
    ...(includeMembers
      ? {
          members: members.map(member => ({
            uuid: member.uuid,
            name: member.name,
            type: getElementType(member) ?? member.type,
          })),
        }
      : {}),
  };
}

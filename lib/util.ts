import {resolveUniqueReference} from '@/lib/modelSafety';

/** MCP image content carries the MIME type separately from the base64 payload. */
export function imageContent(
  dataOrOptions: string | {url: string},
  mimeType: string = 'image/png',
): {content: Array<{type: 'image'; data: string; mimeType: string}>} {
  const data =
    typeof dataOrOptions === 'string' ? dataOrOptions : dataOrOptions.url;
  let base64Data = data;

  if (data.startsWith('data:')) {
    const matches = data.match(/^data:([^;]+);base64,(.+)$/);
    if (matches) {
      mimeType = matches[1] || mimeType;
      base64Data = matches[2];
    }
  }

  return {
    content: [
      {
        type: 'image' as const,
        data: base64Data,
        mimeType,
      },
    ],
  };
}

export function getProjectTextures(): Texture[] {
  return Project?.textures ? [...Project.textures] : [];
}

export function getProjectTexture(id: string): Texture | null {
  const textures = getProjectTextures();
  const uuidMatches = textures.filter(texture => texture.uuid === id);
  if (uuidMatches.length === 1) return uuidMatches[0];
  if (uuidMatches.length > 1) {
    throw new Error(
      `Texture UUID "${id}" is duplicated in the current project. ` +
        'Stop editing and repair the project before continuing.',
    );
  }

  if (/^\d+$/.test(id)) {
    const numericMatches = textures.filter(
      texture => String(texture.id) === id,
    );
    if (numericMatches.length === 1) return numericMatches[0];
    if (numericMatches.length > 1) {
      throw new Error(
        `Texture numeric ID "${id}" is ambiguous (${numericMatches.length} matches: ` +
          `${numericMatches.map(texture => texture.uuid).join(', ')}). Use an exact UUID.`,
      );
    }
  }

  const nameMatches = textures.filter(texture => texture.name === id);
  if (nameMatches.length === 1) return nameMatches[0];
  if (nameMatches.length > 1) {
    throw new Error(
      `Texture name "${id}" is ambiguous (${nameMatches.length} matches: ` +
        `${nameMatches.map(texture => texture.uuid).join(', ')}). Use an exact UUID.`,
    );
  }
  return null;
}

/** Reject texture assignments that Blockbench's current format cannot render. */
export function assertFaceTextureAssignmentSupported(texture: Texture): void {
  if (!Format.single_texture) return;
  const defaultTexture = Texture.getDefault();
  if (!defaultTexture || defaultTexture.uuid !== texture.uuid) {
    throw new Error(
      `Format "${Format.id}" uses one project texture, so faces cannot use ` +
        `"${texture.name}" (${texture.uuid}) while another texture is the default. ` +
        'Consolidate the model into one atlas or make this texture the project default first.',
    );
  }
}

type MutableBarItem = {
  value?: unknown;
  set?: (value: unknown) => unknown;
  change?: (value: unknown) => unknown;
  update?: () => unknown;
};

/** Set a Blockbench toolbar value through the mutator that item exposes. */
export function setBarItemValue(id: string, value: unknown): void {
  const item = (BarItems as unknown as Record<string, MutableBarItem>)[id];
  if (!item) throw new Error(`Blockbench toolbar item "${id}" is unavailable.`);
  if (typeof item.set === 'function') {
    item.set(value);
    return;
  }
  if ('value' in item) {
    item.value = value;
    item.update?.();
    return;
  }
  if (typeof item.change === 'function') {
    item.change(value);
    return;
  }
  throw new Error(
    `Blockbench toolbar item "${id}" does not expose a value mutator.`,
  );
}

/** Resolve the intended texture without changing the editor's selection. */
export function resolveTexture(id?: string): Texture {
  if (!id) {
    const active = Texture.selected ?? Texture.getDefault();
    if (!active) {
      throw new Error(
        'No texture available. Use create_texture first, or pass texture_id explicitly.',
      );
    }
    return active;
  }
  const texture = getProjectTexture(id);
  if (!texture) {
    throw new Error(
      `Texture "${id}" not found. Use list_textures to see available textures.`,
    );
  }
  return texture;
}

/** Native paint actions operate on Texture.selected. */
export function getAndActivateTexture(id?: string): Texture {
  const texture = resolveTexture(id);
  if (Texture.selected?.uuid !== texture.uuid) texture.select();
  return texture;
}

/** Deduplicate shared objects without hiding distinct nodes with the same UUID. */
function getOutlinerCandidates(): Array<OutlinerElement | Group> {
  const seen = new Set<OutlinerElement | Group>();
  const visit = (node: OutlinerNode): void => {
    const candidate = node as OutlinerElement | Group;
    if (seen.has(candidate)) return;
    seen.add(candidate);
    const children = (node as OutlinerNode & {children?: OutlinerNode[]})
      .children;
    if (Array.isArray(children)) children.forEach(visit);
  };
  for (const node of Outliner.root ?? []) visit(node);
  for (const node of Outliner.elements ?? []) seen.add(node);
  for (const group of Group.all ?? []) seen.add(group);
  return [...seen];
}

export function findGroupOrThrow(name: string): Group {
  return resolveUniqueReference(
    name,
    getOutlinerCandidates().filter(
      (candidate): candidate is Group => candidate instanceof Group,
    ),
    'Bone/group',
    'list_outline',
  );
}

export function findMeshOrThrow(id: string): Mesh {
  return resolveUniqueReference(id, Mesh.all, 'Mesh', 'list_outline');
}

export function findElementOrThrow(id: string): OutlinerElement | Group {
  return resolveUniqueReference(
    id,
    getOutlinerCandidates(),
    'Element',
    'list_outline',
  );
}

export function findTextureOrThrow(id: string): Texture {
  const texture = getProjectTexture(id);
  if (!texture) {
    throw new Error(
      `Texture "${id}" not found. Use list_textures to see available textures.`,
    );
  }
  return texture;
}

export function findTextureGroupOrThrow(id: string): TextureGroup {
  return resolveUniqueReference(
    id,
    TextureGroup.all,
    'Material/texture group',
    'list_materials',
  );
}

export function getChannelTextureInfo(textures: Texture[], channel: string) {
  const matches = textures.filter(
    (texture: Texture) => texture.pbr_channel === channel,
  );
  if (matches.length > 1) {
    throw new Error(
      `PBR channel "${channel}" is ambiguous (${matches.length} textures: ` +
        `${matches.map(texture => texture.uuid).join(', ')}). Repair the material group first.`,
    );
  }
  const tex = matches[0];
  return tex
    ? {name: tex.name, uuid: tex.uuid, hasTexture: true}
    : {hasTexture: false};
}

export function getMeshOrSelected(meshId?: string): Mesh {
  if (meshId) {
    return findMeshOrThrow(meshId);
  }
  const selected = Mesh.selected[0];
  if (!selected) {
    throw new Error(
      'No mesh selected and no mesh_id provided. Select a mesh or provide a mesh_id. Use list_outline to see available meshes.',
    );
  }
  return selected;
}

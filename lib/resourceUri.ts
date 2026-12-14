/**
 * Helpers for building and resolving human-readable MCP resource URIs.
 *
 * A resource URI looks like `scope://<id>`. Historically `<id>` was always the
 * element UUID, which is opaque. These helpers prefer a slugified element name
 * when it is unique among its siblings, falling back to a slug-qualified UUID
 * on collision, or the raw UUID if the name is missing or unprintable.
 *
 * The resolution side (`findByResourceId`) accepts any of:
 *   - raw UUID
 *   - raw name (exact match)
 *   - slug of the name (case-insensitive)
 *   - slug~UUID format emitted on collision
 */

const SLUG_MAX_LENGTH = 40;
const UUID_DISAMBIGUATOR_LENGTH = 8;

/**
 * Normalizes a display name into a URI-safe slug.
 * Returns an empty string when the input has no URI-safe characters.
 */
export function slugify(name: string | null | undefined): string {
  if (!name) return '';
  const normalized = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized.slice(0, SLUG_MAX_LENGTH).replace(/-+$/g, '');
}

export interface NamedItem {
  uuid: string;
  name?: string | null;
}

/**
 * Builds human-readable ID fragments for a resource list in input order.
 *
 * Preference order:
 *   1. `<slug>` when the slug is non-empty and unique among siblings
 *   2. `<slug>~<uuid8>` when the slug collides, using the full UUID if prefixes collide
 *   3. `<uuid>` when the name is missing or produces an empty slug
 *
 * The input is snapshotted once so identity checks stay linear as the list grows.
 */
export function makeResourceIds(items: readonly NamedItem[]): string[] {
  const entries = items.map(item => ({
    uuid: item.uuid,
    slug: slugify(item.name),
  }));
  const uuids = new Set<string>();
  const slugCounts = new Map<string, number>();
  const prefixCounts = new Map<string, number>();

  for (const {uuid, slug} of entries) {
    if (uuids.has(uuid)) {
      throw new Error(`Resource UUID "${uuid}" is duplicated.`);
    }
    uuids.add(uuid);
    if (slug) {
      slugCounts.set(slug, (slugCounts.get(slug) ?? 0) + 1);
      const prefix = `${slug}~${uuid.slice(0, UUID_DISAMBIGUATOR_LENGTH)}`;
      prefixCounts.set(prefix, (prefixCounts.get(prefix) ?? 0) + 1);
    }
  }

  return entries.map(({uuid, slug}) => {
    if (!slug || uuids.has(slug)) return uuid;
    if (slugCounts.get(slug) === 1) return slug;

    const prefix = `${slug}~${uuid.slice(0, UUID_DISAMBIGUATOR_LENGTH)}`;
    // UUID prefixes can collide; use the full UUID so every listed URI resolves uniquely.
    return prefixCounts.get(prefix) === 1 ? prefix : `${slug}~${uuid}`;
  });
}

/** Exact UUIDs have priority. Every other form must identify one object. */
export function findByResourceId<T extends NamedItem>(
  items: readonly T[],
  id: string | null | undefined,
): T | undefined {
  if (!id) return undefined;

  const uuidMatches = items.filter(item => item.uuid === id);
  if (uuidMatches.length === 1) return uuidMatches[0];
  if (uuidMatches.length > 1) {
    throw new Error(
      `Resource UUID "${id}" is duplicated (${uuidMatches.length} matches).`,
    );
  }

  const nameMatches = items.filter(item => item.name === id);
  if (nameMatches.length === 1) return nameMatches[0];
  if (nameMatches.length > 1) {
    throw new Error(
      `Resource name "${id}" is ambiguous (${nameMatches.length} matches: ` +
        `${nameMatches.map(item => item.uuid).join(', ')}). Use a collision-qualified URI or UUID.`,
    );
  }

  const tildeIndex = id.indexOf('~');
  if (tildeIndex > 0) {
    const slugPart = id.slice(0, tildeIndex).toLowerCase();
    const uuidPart = id.slice(tildeIndex + 1);
    const matches = items.filter(
      item => slugify(item.name) === slugPart && item.uuid.startsWith(uuidPart),
    );
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      throw new Error(
        `Resource ID "${id}" is ambiguous (${matches.length} UUID-prefix matches). Use a full UUID.`,
      );
    }
  }

  const slugLower = id.toLowerCase();
  const slugMatches = items.filter(
    item => item.name && slugify(item.name) === slugLower,
  );
  if (slugMatches.length === 1) return slugMatches[0];
  if (slugMatches.length > 1) {
    throw new Error(
      `Resource slug "${id}" is ambiguous (${slugMatches.length} matches: ` +
        `${slugMatches.map(item => item.uuid).join(', ')}). Use a collision-qualified URI or UUID.`,
    );
  }
  return undefined;
}

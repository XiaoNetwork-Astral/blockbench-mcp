import {describe, expect, test} from 'bun:test';
import {
  checkUndoTravel,
  hashUndoPrefix,
  sanitizeForAudit,
  stringifyAuditValue,
} from '@/lib/auditCore';

describe('audit sanitization', () => {
  test('redacts credentials and omits bulk payloads before persistence', () => {
    const value = sanitizeForAudit({
      name: 'flower_edit',
      access_token: 'should-never-be-stored',
      nested: {password: 'also-secret'},
      image: 'A'.repeat(1024),
    }) as Record<string, unknown>;

    expect(value.access_token).toBe('[redacted]');
    expect((value.nested as Record<string, unknown>).password).toBe(
      '[redacted]',
    );
    expect(value.image).toBe(
      '[omitted binary/base64 payload: 1024 characters]',
    );
  });

  test('handles circular values and bounds serialized details', () => {
    const value: Record<string, unknown> = {name: 'loop'};
    value.self = value;
    const text = stringifyAuditValue(value, 80);
    expect(text).toContain('circular reference');
    expect(text.length).toBeLessThanOrEqual(140);
  });

  test('filters named credentials in objects, URLs, and serialized text', () => {
    const value = stringifyAuditValue({
      private_key: 'synthetic-key',
      warning: new Error(
        'client_secret=synthetic-client private_key=synthetic-private',
      ),
      url: 'https://example.test/?client_secret=synthetic-url&mode=model',
      json: '{"refresh_token":"synthetic-refresh","name":"example"}',
    });
    expect(value).not.toContain('synthetic-');
    expect(value).toContain('&mode=model');
    expect(value).toContain('example');
  });

  test('redacts credentials in text, error fields, and serialization failures', () => {
    const value = sanitizeForAudit(
      'Request failed https://example.test/?token=synthetic-token&access_token=synthetic-access&api_key=synthetic-key&password=synthetic-password; Bearer synthetic-bearer',
    ) as string;
    expect(value).not.toContain('synthetic-');
    expect(value).toContain('[redacted]');

    const keyedText = sanitizeForAudit(
      'token=synthetic-token access_token: synthetic-access api_key=synthetic-key password: synthetic-password',
    ) as string;
    expect(keyedText).not.toContain('synthetic-');

    const error = new Error('Request failed with Bearer synthetic-error-token');
    error.stack = 'Error: api_key=synthetic-stack-key';
    const sanitizedError = sanitizeForAudit(error) as {
      message: string;
      stack: string;
    };
    expect(sanitizedError.message).not.toContain('synthetic-');
    expect(sanitizedError.stack).not.toContain('synthetic-');

    const unserializable = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('Serialization failed: password=synthetic-fallback');
        },
      },
    );
    const fallback = stringifyAuditValue(unserializable);
    expect(fallback).not.toContain('synthetic-');
    expect(fallback).toContain('[redacted]');
    expect(sanitizeForAudit('The token is invalid.') as string).toBe(
      'The token is invalid.',
    );
  });
});

describe('per-model Undo travel validation', () => {
  test('accepts the same model branch and marks manual entries as unsafe', () => {
    const entries = ['model-a:1', 'model-a:2', 'model-a:3'];
    const ownership = new Map([
      [entries[0], {source: 'mcp' as const}],
      [entries[1], {source: 'user' as const}],
      [entries[2], {source: 'mcp' as const}],
    ]);
    const result = checkUndoTravel({
      currentEntryIds: entries,
      currentIndex: 3,
      targetIndex: 1,
      targetPrefixHash: hashUndoPrefix(entries.slice(0, 1)),
      ownership,
    });

    expect(result.compatible).toBe(true);
    expect(result.direction).toBe('undo');
    expect(result.steps).toBe(2);
    expect(result.unsafeEntryIds).toEqual(['model-a:2']);
  });

  test('rejects a target from a different or rewritten model history', () => {
    const modelA = ['model-a:1', 'model-a:2'];
    const modelB = ['model-b:1', 'model-b:2'];
    const result = checkUndoTravel({
      currentEntryIds: modelB,
      currentIndex: 2,
      targetIndex: 1,
      targetPrefixHash: hashUndoPrefix(modelA.slice(0, 1)),
      ownership: new Map(),
    });

    expect(result.compatible).toBe(false);
    expect(result.reason).toContain('branch has changed');
  });
});

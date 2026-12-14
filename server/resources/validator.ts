import {createResource} from '@/lib/factories';

interface ValidatorButton {
  name: string;
}

interface ValidatorProblem {
  message: string;
  buttons?: ValidatorButton[];
}

interface ValidatorCheckInstance {
  id: string;
  type?: string;
  update_triggers: string[];
  errors: ValidatorProblem[];
  warnings: ValidatorProblem[];
  plugin?: string;
}

interface ValidatorSingleton {
  checks: ValidatorCheckInstance[];
  warnings: ValidatorProblem[];
  errors: ValidatorProblem[];
  triggers: string[];
}

declare const Validator: ValidatorSingleton;

interface ElementReference {
  type: string;
  name: string;
  uuid: string;
}

/** Blockbench reports display names. Preserve every match when names collide. */
function extractElementRefs(problem: ValidatorProblem): ElementReference[] {
  const refs: ElementReference[] = [];

  if (!problem.buttons) return refs;

  const cubeMatch = problem.message.match(/cube\s+"([^"]+)"/i);
  if (cubeMatch) {
    const cubeName = cubeMatch[1];
    for (const cube of Cube.all.filter(
      candidate => candidate.name === cubeName,
    )) {
      refs.push({type: 'cube', name: cube.name, uuid: cube.uuid});
    }
  }

  const textureMatch = problem.message.match(/texture\s+"([^"]+)"/i);
  if (textureMatch) {
    const textureName = textureMatch[1];
    const textures = Texture.all.filter(
      t => t.name === textureName || t.folder + '/' + t.name === textureName,
    );
    for (const texture of textures) {
      refs.push({type: 'texture', name: texture.name, uuid: texture.uuid});
    }
  }

  const animationMatch = problem.message.match(/in\s+"([^"]+)"/i);
  if (animationMatch) {
    const animName = animationMatch[1];
    for (const animation of Animator.animations) {
      if (animation.name !== animName) continue;
      refs.push({
        type: 'animation',
        name: animation.name,
        uuid: animation.uuid,
      });
    }
  }

  const boneMatch = problem.message.match(/on\s+"([^"]+)"/i);
  if (boneMatch && !animationMatch) {
    const boneName = boneMatch[1];
    for (const group of Group.all.filter(
      candidate => candidate.name === boneName,
    )) {
      refs.push({type: 'group', name: group.name, uuid: group.uuid});
    }
  }

  return refs;
}

function serializeProblem(problem: ValidatorProblem, isError: boolean) {
  const elementRefs = extractElementRefs(problem);

  return {
    message: problem.message,
    severity: isError ? 'error' : 'warning',
    hasActions: (problem.buttons?.length ?? 0) > 0,
    actionNames: problem.buttons?.map(b => b.name) ?? [],
    elementRefs,
  };
}

function serializeCheck(check: ValidatorCheckInstance) {
  return {
    id: check.id,
    type: check.type ?? null,
    updateTriggers: check.update_triggers,
    plugin: check.plugin ?? null,
    currentErrors: check.errors.length,
    currentWarnings: check.warnings.length,
  };
}

export function registerValidatorResources() {
  createResource('validator-status', {
    uriTemplate: 'validator://status',
    title: 'Validator Status',
    description:
      'Returns the current validation status including error/warning counts and a summary of all problems.',
    async listCallback() {
      const totalProblems = Validator.errors.length + Validator.warnings.length;
      return {
        resources: [
          {
            uri: 'validator://status',
            name: 'Validation Status',
            description:
              totalProblems === 0
                ? 'No validation problems'
                : `${Validator.errors.length} errors, ${Validator.warnings.length} warnings`,
            mimeType: 'application/json',
          },
        ],
      };
    },
    async readCallback(uri) {
      const errors = Validator.errors.map(e => serializeProblem(e, true));
      const warnings = Validator.warnings.map(w => serializeProblem(w, false));

      return {
        contents: [
          {
            uri: uri.href,
            text: JSON.stringify(
              {
                summary: {
                  totalProblems: errors.length + warnings.length,
                  errorCount: errors.length,
                  warningCount: warnings.length,
                  checkCount: Validator.checks.length,
                  triggers: Validator.triggers,
                },
                errors,
                warnings,
              },
              null,
              2,
            ),
            mimeType: 'application/json',
          },
        ],
      };
    },
  });

  createResource('validator-checks', {
    uriTemplate: 'validator://checks/{id}',
    title: 'Validator Checks',
    description:
      'Returns information about registered validator checks. Use without an ID to list all checks, or provide a check ID to get details about a specific check.',
    async listCallback() {
      if (Validator.checks.length === 0) {
        return {resources: []};
      }

      return {
        resources: Validator.checks.map(check => ({
          uri: `validator://checks/${check.id}`,
          name: check.id,
          description: `Triggers: ${check.update_triggers.join(', ') || 'manual'}`,
          mimeType: 'application/json',
        })),
      };
    },
    async readCallback(uri, {id}) {
      if (!id) {
        return {
          contents: [
            {
              uri: uri.href,
              text: JSON.stringify(
                {
                  checks: Validator.checks.map(serializeCheck),
                  count: Validator.checks.length,
                  allTriggers: Validator.triggers,
                },
                null,
                2,
              ),
              mimeType: 'application/json',
            },
          ],
        };
      }

      const checkMatches = Validator.checks.filter(
        candidate => candidate.id === id,
      );
      if (checkMatches.length > 1) {
        throw new Error(
          `Validator check ID "${id}" is ambiguous (${checkMatches.length} matches).`,
        );
      }
      const check = checkMatches[0];
      if (!check) {
        throw new Error(`Validator check with ID "${id}" not found.`);
      }

      return {
        contents: [
          {
            uri: uri.href,
            text: JSON.stringify(
              {
                ...serializeCheck(check),
                errors: check.errors.map(e => serializeProblem(e, true)),
                warnings: check.warnings.map(w => serializeProblem(w, false)),
              },
              null,
              2,
            ),
            mimeType: 'application/json',
          },
        ],
      };
    },
  });

  registerProblems('warnings');
  registerProblems('errors');
}

function registerProblems(kind: 'warnings' | 'errors') {
  const isError = kind === 'errors';
  const title = isError ? 'Errors' : 'Warnings';
  const uriTemplate = `validator://${kind}`;
  createResource(`validator-${kind}`, {
    uriTemplate,
    title: `Validator ${title}`,
    description: `Returns all current validation ${kind} with element references where available.`,
    async listCallback() {
      const count = Validator[kind].length;
      return {
        resources: [
          {
            uri: uriTemplate,
            name: `Validation ${title}`,
            description: count
              ? `${count} ${isError ? 'error' : 'warning'}(s)`
              : `No ${kind}`,
            mimeType: 'application/json',
          },
        ],
      };
    },
    async readCallback(uri) {
      const problems = Validator[kind].map(problem =>
        serializeProblem(problem, isError),
      );
      const byElementType: Record<string, typeof problems> = {};
      const unlinked: typeof problems = [];
      for (const problem of problems) {
        const ref = problem.elementRefs[0];
        if (!ref) {
          unlinked.push(problem);
          continue;
        }
        (byElementType[ref.type] ??= []).push(problem);
      }

      return {
        contents: [
          {
            uri: uri.href,
            text: JSON.stringify(
              {
                count: problems.length,
                [kind]: problems,
                byElementType,
                [`unlinked${title}`]: unlinked,
              },
              null,
              2,
            ),
            mimeType: 'application/json',
          },
        ],
      };
    },
  });
}

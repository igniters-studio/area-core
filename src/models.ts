/**
 * The models area-core recommends for each task its skills hand to the developer's coding agent:
 * writing the plan, auditing, fixing. A model enters this list only when the evals of the skills
 * justify it, with a link to them. None does yet: the list is empty, and every skill, the MCP server
 * and every audit say so. The list guides and never blocks: an agent with another model works the
 * same, and is told.
 *
 * `area-core score` computes its verdicts without a model. A score that starts from an audit's
 * inventory, which the agent wrote, is indicative whatever the model: the list only says whether
 * area-core has checked that model at the task.
 */

export const MODEL_TASKS = ['plan', 'audit', 'fix'] as const;
export type ModelTask = (typeof MODEL_TASKS)[number];

export interface ValidatedModel {
  /** The model's id, as the agent names it (e.g. the id its API takes). */
  readonly id: string;
  readonly tasks: readonly ModelTask[];
  /** Where the evals that validate it are published. */
  readonly evals: string;
}

export const VALIDATED_MODELS: readonly ValidatedModel[] = [];

/** One way to write a model id: trimmed, lower case. */
const normal = (id: string) => id.trim().toLowerCase();

/** The ids validated for a task. */
export function recommendedModels(task: ModelTask, list: readonly ValidatedModel[] = VALIDATED_MODELS): string[] {
  return list.filter((m) => m.tasks.includes(task)).map((m) => m.id);
}

export interface ModelStatus {
  readonly task: ModelTask;
  /** The model asked about; null when the agent did not say. */
  readonly model: string | null;
  readonly validated: boolean;
  /** The models validated for the task. */
  readonly recommended: string[];
  /** What to tell the developer, in English. */
  readonly message: string;
  /** What to do about it, for an agent about to run a skill: never a stop. Absent when the model is validated. */
  readonly advice?: string;
}

/** Whether a model is validated for a task, and what to say about it. Never a refusal. */
export function modelStatus(model: string | null | undefined, task: ModelTask, list: readonly ValidatedModel[] = VALIDATED_MODELS): ModelStatus {
  return statusAmong(model, task, recommendedModels(task, list));
}

/** The same, against the ids validated for the task, such as a diagnostic records them. */
export function statusAmong(model: string | null | undefined, task: ModelTask, recommended: readonly string[]): ModelStatus {
  const id = model?.trim() ? model.trim() : null;
  const validated = id !== null && recommended.some((r) => normal(r) === normal(id));
  const goOn = `Nothing stops the skill: ${task === 'audit' ? 'read its score as indicative' : 'review what it writes'}.`;
  if (validated) return { task, model: id, validated, recommended: [...recommended], message: `${id} is validated for the ${task} task by area-core's evals.` };
  let message: string;
  if (!recommended.length) message = `area-core has validated no model for the ${task} task yet: the evals of its skills are not in place, so ${id ?? 'the model, which the agent did not name,'} is not validated either.`;
  else if (id === null) message = `The agent did not name its model: area-core cannot tell whether it is one it validated for the ${task} task (${recommended.join(', ')}).`;
  else message = `${id} is not among the models area-core validated for the ${task} task (${recommended.join(', ')}).`;
  const advice = recommended.length ? goOn : `${goOn} Use the most capable model your agent offers.`;
  return { task, model: id, validated, recommended: [...recommended], message, advice };
}

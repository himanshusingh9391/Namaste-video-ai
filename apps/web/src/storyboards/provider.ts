import 'server-only';
import { geminiConfig, ProviderError } from '../ideas/providers';
import { revisionPromptVersion, reviseStoryboard } from './revisions';
import { planStoryboard, plannerPromptVersion, type PlanningDiagnostic } from './planner';
import type { StoryboardProvider } from './service';

export const defaultProvider = (model?: string): StoryboardProvider => {
  const config = { ...geminiConfig(), ...(model ? { model } : {}) };
  return {
    model: config.model,
    run: (input, context) => {
      const observe = (event: PlanningDiagnostic) => console.info(JSON.stringify({ event: 'storyboard_provider_result', requestId: context.requestId, model: config.model, ...event }));
      const options = { deadline: context.deadline, progress: context.progress };
      return context.revision
        ? reviseStoryboard({ idea: input, source: context.revision.source, request: context.revision.request, planStale: false }, config, fetch, observe, options)
        : planStoryboard(input, config, fetch, observe, options);
    },
  };
};

export const hostedProvider = (model: string) => {
  try { return defaultProvider(model); }
  catch (error) { throw error instanceof ProviderError ? error : new ProviderError('PROVIDER_CONFIGURATION'); }
};

export { plannerPromptVersion, revisionPromptVersion };

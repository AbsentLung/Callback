// The only way app code talks to a model; providers (Ollama now, Claude later) implement it.
export type LlmRequest = {
  system?: string;
  prompt: string;
  // Ask the model for a single JSON object; callers still validate it with Zod.
  json?: boolean;
  temperature?: number;
};

export interface LlmProvider {
  generate(request: LlmRequest): Promise<string>;
}

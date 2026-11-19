import { config } from '../config';
import { GeminiProvider } from './gemini';
import { MockProvider } from './mock';
import { AiError, type AiProvider } from './types';

export * from './types';

let instance: AiProvider | null = null;

/** Stands in when no API key is set: every call fails with a clear, non-retryable reason. */
class UnconfiguredProvider implements AiProvider {
  readonly name = 'not-configured';
  readonly isMock = false;
  async generateStructured(): Promise<never> {
    throw new AiError('not_configured', 'AI grading is not configured (no GEMINI_API_KEY in server/.env).');
  }
}

export const aiConfigured = (): boolean => config.ai.provider === 'mock' || Boolean(config.ai.geminiApiKey);

/** The configured AI provider. Adding a vendor = one new class + one branch here. */
export function getAiProvider(): AiProvider {
  instance ??= config.ai.provider === 'mock' ? new MockProvider() : aiConfigured() ? new GeminiProvider() : new UnconfiguredProvider();
  return instance;
}

/** Test hook: inject a fake provider. */
export function setAiProvider(provider: AiProvider | null): void {
  instance = provider;
}

export const aiProviderInfo = () => ({ name: config.ai.provider, isMock: config.ai.provider === 'mock', configured: aiConfigured() });

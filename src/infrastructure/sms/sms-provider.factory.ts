import { ISmsProvider } from './sms.types.js';
import { Fast2SmsProvider } from './providers/fast2sms.provider.js';
import { MockSmsProvider } from './providers/mock.provider.js';
import { ENV } from '../../config/env.js';
import { logger } from '../../observability/logger.js';

export type ProviderCreator = () => ISmsProvider;

export class SmsProviderFactory {
  private static registry = new Map<string, ProviderCreator>();
  private static instances = new Map<string, ISmsProvider>();

  static {
    // Register built-in providers
    this.register('mock', () => new MockSmsProvider());
    this.register('fast2sms', () => new Fast2SmsProvider());
  }

  /**
   * Register a new SMS provider adapter
   */
  public static register(name: string, creator: ProviderCreator): void {
    this.registry.set(name.toLowerCase(), creator);
  }

  public static registerProvider(name: string, creator: ProviderCreator): void {
    this.register(name, creator);
  }

  /**
   * Get an SMS provider by name or from environment configuration
   */
  public static getProvider(name?: string): ISmsProvider {
    const providerName = (name || (ENV as any).SMS_PROVIDER || process.env.SMS_PROVIDER || 'mock').toLowerCase();

    if (this.instances.has(providerName)) {
      return this.instances.get(providerName)!;
    }

    const creator = this.registry.get(providerName);
    if (!creator) {
      logger.warn(`[SmsProviderFactory] Unknown provider "${providerName}". Falling back to mock provider.`);
      return this.getProvider('mock');
    }

    const instance = creator();
    this.instances.set(providerName, instance);
    logger.info(`[SmsProviderFactory] Initialized SMS provider: "${providerName}"`);
    return instance;
  }

  /**
   * Clears cached instances (useful for testing and hot reloading)
   */
  public static reset(): void {
    this.instances.clear();
  }
}

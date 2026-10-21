/**
 * Configuration error. Messages name the offending variable and — for anything
 * registered as a secret — never include its value (spec §12, secrets management).
 */
export class ConfigError extends Error {
  readonly variable: string;

  constructor(variable: string, message: string) {
    super(`${variable}: ${message}`);
    this.name = 'ConfigError';
    this.variable = variable;
  }
}

/**
 * Environment variables that carry secret material. Values of these variables are
 * never interpolated into error messages, logs or diagnostics.
 */
export const SECRET_VARIABLES: ReadonlySet<string> = new Set([
  'DATABASE_URL',
  'REDIS_URL',
  'SESSION_SECRET',
  'JWT_SECRET'
]);

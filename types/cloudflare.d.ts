interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta: Record<string, unknown>;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

declare module "cloudflare:workers" {
  export const env: {
    DB: D1Database;
    ASSETS: Fetcher;
    IMAGES: {
      input(stream: ReadableStream): {
        transform(options: Record<string, unknown>): {
          output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
        };
      };
    };
    /* Identity trust configuration. Both are optional: with neither set, the deployment is
     * in the documented platform-header mode; a secret switches the institution routes to
     * the signed proxy mode. */
    KIDYCODE_IDENTITY_SECRET?: string;
    KIDYCODE_IDENTITY_TRUST?: string;
    /* Migration: provider-backed adult login. Missing mode defaults to deny. */
    KIDYCODE_AUTH_MODE?: string;
    KIDYCODE_GOOGLE_AUTH?: string;
    KIDYCODE_LEARNER_ENROLMENT?: string;
    SUPABASE_URL?: string;
    SUPABASE_PUBLISHABLE_KEY?: string;
  };
}

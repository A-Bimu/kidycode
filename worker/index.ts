/** KidyCode Cloudflare Worker entry point. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";
import { handleAdultEmailCallback } from "../lib/adult-password-auth";

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  KIDYCODE_AUTH_MODE?: string;
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Supabase's default templates return to the configured Site URL.
    if (request.method === "GET" && url.pathname === "/" &&
        (url.searchParams.has("code") || url.searchParams.has("error_code"))) {
      return handleAdultEmailCallback(request, {
        mode: env.KIDYCODE_AUTH_MODE,
        url: env.SUPABASE_URL,
        publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
      });
    }

    const staticPages: Record<string, string> = {
      "/": "/landing.html",
      "/adult": "/adult/index.html",
      "/adult/": "/adult/index.html",
      "/young": "/young/index.html",
      "/young/": "/young/index.html",
    };

    const staticPath = staticPages[url.pathname];
    if (staticPath) {
      return env.ASSETS.fetch(new Request(new URL(staticPath, request.url)));
    }

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    return handler.fetch(request, env, ctx);
  },
};

export default worker;

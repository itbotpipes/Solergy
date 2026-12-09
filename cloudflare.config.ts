import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "solergy",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-30",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      NEXT_PUBLIC_FIREBASE_API_KEY: bindings.secret(),
      FIREBASE_PROJECT_ID: bindings.secret(),
      FIREBASE_CLIENT_EMAIL: bindings.secret(),
      FIREBASE_PRIVATE_KEY: bindings.secret(),
      NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: bindings.secret(),
      CLOUDINARY_CLOUD_NAME: bindings.secret(),
      CLOUDINARY_API_KEY: bindings.secret(),
      CLOUDINARY_API_SECRET: bindings.secret(),
      ADMIN_EMAIL: bindings.secret(),
      ADMIN_PASSWORD: bindings.secret(),
    },
  }),
});

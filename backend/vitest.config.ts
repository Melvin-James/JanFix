import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      reportsDirectory: "./coverage",
      include: ["src/**/*.ts"],
      exclude: [
        "src/tests/**",
        "src/server.ts",
        "src/**/dto/**",
        "src/**/interface/**",
        "src/**/types/**",
        "src/application/use-cases/usecase interfaces/**",
      ],
    },
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          globals: false,
          include: ["tests/unit/**/*.test.ts"],
          setupFiles: ["tests/setup/unitSetup.ts"],
        },
      },
      {
        test: {
          name: "integration",
          environment: "node",
          globals: false,
          include: ["tests/integration/**/*.test.ts"],
          setupFiles: ["tests/setup/integrationSetup.ts"],
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});

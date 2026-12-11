import { defineConfig, globalIgnores } from "eslint/config";
import prettierConfig from "eslint-config-prettier/flat";
import importX from "eslint-plugin-import-x";
import reactHooks from "eslint-plugin-react-hooks";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import testingLibrary from "eslint-plugin-testing-library";
import globals from "globals";
import tseslint from "typescript-eslint";

import js from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";

export default defineConfig([
  globalIgnores([
    "**/.next",
    "**/build",
    "**/out",
    "**/public",
    "**/experiments",
    "next-env.d.ts",
  ]),

  js.configs.recommended,
  tseslint.configs.recommended,

  {
    files: ["**/*.{ts,tsx,js,jsx,mjs}"],
    plugins: {
      "@next/next": nextPlugin,
      "import-x": importX,
      "react-hooks": reactHooks,
      "simple-import-sort": simpleImportSort,
    },
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      ...nextPlugin.configs.recommended.rules,

      // Hooks: catch conditional hooks and stale closures
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",

      // TypeScript
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          ignoreRestSiblings: true,
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrors: "none",
        },
      ],

      // Imports
      "import-x/no-useless-path-segments": ["error", { noUselessIndex: true }],
      "simple-import-sort/exports": "error",
      "simple-import-sort/imports": [
        "error",
        {
          groups: [
            // External packages
            ["^\\w"],
            // Internal absolute imports (tsconfig paths)
            ["^@/", "^db", "^components/", "^hooks/", "^pages/", "^styles/"],
            // Relative imports
            ["^\\."],
          ],
        },
      ],
    },
  },

  // CommonJS scripts
  {
    files: ["**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },

  // Tests
  {
    files: ["tests/**", "**/*.{test,spec}.{ts,tsx}"],
    ...testingLibrary.configs["flat/react"],
    languageOptions: { globals: globals.jest },
    rules: {
      ...testingLibrary.configs["flat/react"].rules,
      // The player tests inspect the Mixcloud iframe markup directly
      "testing-library/no-node-access": "off",
    },
  },

  // Must be last: turns off rules that conflict with Prettier
  prettierConfig,
]);

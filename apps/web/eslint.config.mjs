import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Words people read belong in src/i18n, so every language has them.
  {
    files: ["src/**/*.tsx"],
    rules: {
      "react/jsx-no-literals": "error",
      "no-restricted-syntax": ["error", { selector: "JSXAttribute[name.name=/^(alt|aria-label|title)$/] > Literal", message: "Use t() with a key from src/i18n." }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;

# Coding conventions

- Follow strict TypeScript and existing Prettier formatting. Use type-only imports and explicit `.ts` paths for Node modules. Keep shared browser imports free of Node runtime dependencies.
- Keep calculations pure and testable. Keep I/O in server and transport modules. Prefer small React functions and existing CSS theme variables.
- For a new setting, update the shared type, defaults, validation, form submission, saved-state compatibility and affected tests. Decide whether an edit resets setup replay or risk warnings.
- Keep repository documentation in English. Update only the affected topic when a convention changes.

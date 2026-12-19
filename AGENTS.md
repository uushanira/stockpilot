# Repository Guidelines

## Project Structure & Module Organization

This checkout is currently an empty project scaffold: no source, test, or asset directories are present yet. Keep application code, tests, and static assets in clearly named top-level directories (for example, `src/`, `tests/`, and `assets/`) as the project takes shape. Group related modules by feature and keep tests close to the code they cover or consistently under `tests/`.

## Build, Test, and Development Commands

No build system or package scripts are configured in this checkout. When adding one, document its canonical local commands in the README and keep them runnable from the repository root. Prefer standard project entry points such as `npm run dev`, `npm test`, or `make build` only when the corresponding configuration exists.

## Coding Style & Naming Conventions

Follow the formatter and linter adopted by the project rather than introducing competing tools. Use descriptive names that match the language conventions: for example, `snake_case` for Python modules and `camelCase` for JavaScript or TypeScript functions. Keep files focused and avoid adding generated output or local environment files to source control.

## Testing Guidelines

No test framework or test suite is configured yet. Add tests alongside new behavior, use the framework's standard test discovery and naming patterns, and record the command needed to run them. Include regression coverage when fixing a defect.

## Commit & Pull Request Guidelines

There is no Git history available in this checkout to establish commit conventions. Use concise imperative commit subjects (for example, `Add inventory import`) until repository conventions are established. Pull requests should explain the change and its rationale, list validation performed, link related issues when applicable, and include screenshots for user-visible changes.

## Security & Configuration

Keep credentials and machine-specific settings out of the repository. Provide a documented example configuration such as `.env.example` when environment variables are introduced, and never commit populated secret files.

---
name: frontend-folder-architecture
description: Use when setting up a React/TypeScript web frontend with the nine-folder structure, placing new files, or reviewing import direction in a project that follows this structure.
metadata:
  globs: "src/**/*"
---

# Layer 2 · Frontend folder architecture

<scope>

Use for new web frontends that adopt the nine-folder structure and existing projects that already follow it. Check an existing project's folder tree and local rules before adding or moving files.

</scope>

<core_rules>

- **ARCH-01 · Keep exactly nine folders directly under `src/`.** From lowest to highest, the layers are `config/`, `assets/`, `styles/`, `api/`, `core/`, `effects/`, `components/`, `layouts/`, and `pages/`.
- **ARCH-02 · Keep dependencies one-way.** Lower layers must never import higher ones. Higher layers may import only the folders allowed by the [matrix](../../../layer-3/frontend/frontend-folder-architecture/file-placement-and-imports.md). Pages must never import one another.
- **ARCH-03 · Separate UI, business logic, and networking.** Pass data to components through props. Components must not call APIs directly or access the global business store. Keep `stores/`, `hooks/`, `services/`, and `utils/` in `core/` and keep JSX out of it. Clean up DOM listeners in `effects/`.
- **ARCH-04 · Name files by role.** Use PascalCase for components, pages, and layouts. Use camelCase or kebab-case for logic, API, configuration, effect, and style files. Add a role suffix where appropriate. Keep pages in `pages/<feature>/` and limit each page to 300 lines.
- **ARCH-05 · Verify before handoff.** For added or moved files, check placement, import direction, and affected imports. Run the project's existing type check or build when available.

</core_rules>

<references>

- [File placement and import matrix](../../../layer-3/frontend/frontend-folder-architecture/file-placement-and-imports.md) for placing files or reviewing dependencies.
- [Sample tree and file placement](../../../layer-4/frontend/frontend-folder-architecture/checkout-folder-example.md) for setting up a new structure or reviewing a complete example.
- [Original architecture guide in the repository](../../../../../docs/rules01/rules01.md).

</references>

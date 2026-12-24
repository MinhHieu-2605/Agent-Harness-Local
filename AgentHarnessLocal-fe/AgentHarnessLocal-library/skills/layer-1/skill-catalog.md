# Layer 1 · Skill catalog

| Group | Scope |
| --- | --- |
| [Frontend](frontend/frontend-skills.md) | React interfaces, shared components, interaction flows, and accessibility. |
| [Backend](backend/backend-skills.md) | Business logic, APIs, storage, and processing on the server or in native Rust. |
| [Security](security/security-skills.md) | Defensive reviews, access control, data protection, and secrets management. |
| [Web](../../system-prompts/web/skills/web-skills.md) | Find, verify and cite public information. |

## How the agent finds a skill

1. Select groups by task. A task may span several groups. For instance, adding a delete action may involve Frontend for the dialog, Backend for business logic, and Security if deletion permissions change.
2. In each group index, select a skill by the name the user provided or by its description. Check the layer 2 declaration for its scope. For new files, check the planned path against `metadata.globs` when available.
3. Follow the skill's links to layer 3 guides or layer 4 examples as needed.

## How to add a skill

For Web Research, keep the catalog, guides and examples in `system-prompts/web/skills/`. The web tool index holds the layer 2 declaration.

For other groups, add an entry to `layer-1/<group>/<group>-skills.md` and declare the skill in `layer-2/<group>/<skill>/SKILL.md`. Use the same `<group>/<skill>` path for guides and examples in layers 3 and 4.

The [web tool index](../../system-prompts/web/web-tool-index.md) contains the declaration and workflow. Pass both `skill` and `section` to `read_skill` to open a guide or example. Other groups remain documentation only.

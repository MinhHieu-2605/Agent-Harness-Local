# Layer 1 · Skill catalog

| Group | Scope |
| --- | --- |
| [Frontend](frontend/frontend-skills.md) | React interfaces, shared components, interaction flows, and accessibility. |
| [Backend](backend/backend-skills.md) | Business logic, APIs, storage, and processing on the server or in native Rust. |
| [Security](security/security-skills.md) | Defensive reviews, access control, data protection, and secrets management. |

## How the agent finds a skill

1. Select groups by task. A task may span several groups. For instance, adding a delete action may involve Frontend for the dialog, Backend for business logic, and Security if deletion permissions change.
2. In each group index, select a skill by the name the user provided or by its description. Read its layer 2 `SKILL.md` to confirm scope and review the rules. For new files, check the planned path against `metadata.globs` when available.
3. Follow the skill's links to layer 3 guides or layer 4 examples as needed.

## How to add a skill

Add an entry to `layer-1/<group>/<group>-skills.md` and create `layer-2/<group>/<skill>/SKILL.md`. Use the same `<group>/<skill>` path for guides and examples in layers 3 and 4. Create folders when you have content for them.

The catalog currently uses Markdown links. Apex Local needs a loader or dedicated instructions to read the catalog and select skills automatically.

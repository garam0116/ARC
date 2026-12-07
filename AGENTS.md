# AI Agent Instructions

## 1. Before You Work

1. Read this file.
2. Read `README.md` and `docs/GAME_DESIGN.md`.
3. Check `docs/ROADMAP.md` for the current development stage.
4. Check `docs/DECISIONS.md` before making decisions that may affect architecture, gameplay, scope, or content.
5. Inspect the existing project structure before editing files.

Do not assume that a previous conversation contains the latest project state. The repository documents are the shared source of truth.

## 2. Project Direction

This project is a text-centered idle / incremental game about operating a department inside an opaque records-management institution.

Its core experiences are:

- Producing a basic resource through clicks and automation.
- Purchasing facilities and upgrades to increase production.
- Discovering, displaying, and collecting varied in-game texts.
- Expanding the institution and unlocking additional content.
- Encountering rare, subtle anomalies among otherwise ordinary administrative records.

The game must remain enjoyable without following a mandatory main storyline.

## 3. Non-negotiable Design Principles

- Keep the basic gameplay loop simple and immediately understandable.
- Treat text as core gameplay content and a collectible, not as decoration.
- Use varied, coherent text rather than arbitrary word combinations.
- Keep horror subtle, infrequent, and secondary to ordinary gameplay.
- Preserve a large majority of mundane administrative content; contrast is essential.
- Prefer data-driven content so texts, facilities, upgrades, and milestones can be expanded without rewriting core logic.
- Build in small, testable increments.
- Do not expand scope before the current core loop is stable.

## 4. Originality and IP

The project may take broad genre inspiration from dystopian bureaucracies, information control, secret anomalous-research institutions, and containment-report formats.

Do not copy distinctive names, organizations, characters, symbols, document numbering systems, specific lore, or text from existing works. Create original terminology, institutional structures, classification systems, anomalies, and documents.

## 5. Scope Control

Do not add any of the following to the initial prototype unless the user explicitly approves:

- Combat or complex character progression.
- A choice-driven main campaign.
- Multiplayer or online competition.
- Server-driven live world events.
- Complex crafting or combination systems.
- 3D graphics or elaborate animation.
- Thousands of manually authored texts.
- Prestige / reset systems before the basic loop has been validated.

Do not silently turn optional future systems into prototype requirements.

## 6. Implementation Workflow

For each task:

1. State the intended result in plain language.
2. Inspect the relevant files and current behavior.
3. Identify which files are expected to change.
4. Implement one feature or one tightly related group of features.
5. Run the relevant checks or explain exactly how the user can run them.
6. Report what changed, what was tested, and any remaining limitations.
7. Update project documentation when the implementation changes the actual project state.

Keep the application runnable after each meaningful change.

Do not rewrite working systems without a clear reason. Do not make unrelated changes while implementing a feature.

## 7. Beginner-Friendly Communication

The user is not a software developer.

- Explain technical choices in plain language.
- Give exact, sequential instructions for actions the user must perform.
- When asking the user to run a command, state where to run it and what a successful result looks like.
- Do not assume the user knows how to debug, configure a terminal, or resolve dependency errors.
- Prefer copy-and-pasteable commands and complete file contents when appropriate.
- Do not overwhelm the user with several independent technical tasks at once.

## 8. Technical Decisions

The approved technical foundation (see `docs/DECISIONS.md` D-011 to D-014):

- Platform: single-player web game in the browser. No server, no accounts.
- Stack: TypeScript + Vite + plain HTML/CSS (no UI framework). Tests use Vitest.
- Persistence: browser `localStorage` with a versioned save format (`src/game/save.ts`).
- Deployment: GitHub Pages via `.github/workflows/deploy.yml`.

Do not change these or add new frameworks or dependencies silently. Explain options and trade-offs first, then record approved changes in `docs/DECISIONS.md`.

Project layout:

- `src/data/*.json`: game content and balance values. Add texts, facilities, and upgrades here.
- `src/game/`: game rules without DOM access (`logic.ts`, `save.ts`, `state.ts`, `types.ts`) and their tests.
- `src/main.ts`, `src/ui/`, `src/style.css`, `index.html`: screen rendering and browser glue.

Commands (run in the repository root):

- `npm install`: install dependencies once.
- `npm run dev`: start the local game at the printed address.
- `npm test`: run the automated tests.
- `npm run build`: type-check and build the deployable files into `dist/`.

Run `npm test` and `npm run build` before reporting a change as done.

Prefer simple, maintainable solutions over unnecessary architecture.

## 9. Data and Save Safety

- Keep content and balance data separate from core game logic where practical.
- Add a save-data version when persistent saves are introduced.
- Test saving, loading, and recovery after refresh early.
- Never implement horror effects by damaging actual save data, files, settings, devices, or user privacy.
- Keep anomaly presentation separate from the actual game state.
- Do not claim that data is safe without testing the relevant behavior.

## 10. Documentation Maintenance

Update `docs/ROADMAP.md` when tasks are completed or the current development stage changes.

Update `docs/GAME_DESIGN.md` when an approved design decision changes the intended game.

Add significant approved design or technical decisions to `docs/DECISIONS.md`, including the reason and date when known.

Update `docs/CONTENT_GUIDELINES.md` when the rules for generated or authored text change.

Do not mark a feature complete merely because code was written. Mark it complete only after it has been run or otherwise verified.

## 11. Handling Conflicts and Uncertainty

If implementation requirements conflict with the design documents:

1. Identify the conflicting statements.
2. Explain the practical consequences.
3. Ask the user to decide when the conflict affects product direction or scope.
4. Update the relevant documents after agreement.

Do not invent missing lore, resource names, formulas, or product requirements and present them as approved facts. Clearly label suggestions as proposals.

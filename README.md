# AtoZ PixiJS Game Platform

Interactive educational quiz games built with **Next.js 15**, **React 19**, **TypeScript**, and **PixiJS v8**. Teachers create quizzes; students play them as animated classroom games.

## Features

- **Multiple-choice** and **Splash Dash** PixiJS games (timers, scoring, power-ups, teams)
- **Practice** tab (`/practice`): Sentence Builder, plus beta same-screen Word Bite and Sentence Swim
- **Teacher Tools** (`/tools`, signed-in): Story Creator, temporary Image curator, and other classroom helpers
- Modular engine: `EventBus`, `RuleEngine`, `ScoringManager`, `TimerManager`, `PowerUpManager`, `AssetLoader`
- Quiz CRUD with Zod-validated REST APIs and Prisma/PostgreSQL
- **Clerk** authentication, Paddle Billing, credit accounting, personal AI keys and account administration
- AI question generation via Google Gemini
- [Quiz creation from a chat agent](QUIZ_AGENT_SETUP.md)
- Image search/caching (Pixabay → Vercel Blob)

## Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | Next.js 15 (App Router) |
| UI | React 19, Tailwind CSS, shadcn/ui |
| Games | PixiJS 8, Howler |
| State | Zustand (quiz selection), Pixi managers (gameplay) |
| Database | Prisma → PostgreSQL (Neon-friendly) |
| Auth | Clerk |
| API | REST routes under `src/app/api/` |
| Validation | Zod |
| Tests | Vitest |

## Getting Started

Requires **Node.js 22.23.4+** (24.22.1+ or 26.12.1+ also fine). Node 20 is end-of-life and has no fix for the October 2026 Brotli RCE (CVE-2026-111497).

1. Clone the repo and install dependencies:
   ```bash
   npm install
   ```
2. Copy env template and fill in values:
   ```bash
   cp .env.example .env
   ```
3. Generate Prisma client and migrate:
   ```bash
   npx prisma generate
   npx prisma migrate dev
   ```
4. Run the dev server:
   ```bash
   npm run dev
   ```
5. Open [http://localhost:3000](http://localhost:3000).

See [Production assessment and billing setup](PRODUCTION.md) before deploying. Teachers need Clerk. For local development only, omit the Clerk keys and set `ALLOW_LOCAL_ADMIN=true` to use the legacy identity. This identity cannot access account administration or make purchases.

Use `npm run check:production` to check deployment configuration without printing secrets.

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Next.js dev server |
| `npm run build` | Prisma generate + production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit tests |
| `npm run verify-assets` | Check required `public/` files |

## Project Structure

```
prisma/                 Schema and migrations
public/                 Static assets (see public/ASSETS.md)
scripts/                CI helpers (e.g. verify-assets)
src/app/                App Router pages + REST API routes
src/components/         React UI (game shell, quiz management, shadcn)
src/lib/
  pixi-engine/          Core Pixi engine (BaseGame, managers, UI)
  pixi-games/           Game implementations (multiple-choice, splash-dash, sentence-builder)
  auth.ts               Clerk requireAuth helper
  schemas.ts            Shared Zod schemas
  prisma.ts             Prisma client + retry helpers
src/stores/             Zustand stores
src/types/              Shared TypeScript types
tests/                  Vitest unit tests
```

## Adding a Game

1. Implement a class extending `BaseGame` under `src/lib/pixi-games/<slug>/`.
2. Register it in the `gameFactory` switch in `src/components/game_ui/GameContainer.tsx`.
3. Follow `.cursor/rules/GAME_STARTUP_FLOW.mdc` for init order.

## Docs

**Start here:** [CONTEXT.md](CONTEXT.md) — stack snapshot, directory map, and links to all canon docs.

| Doc | Purpose |
|-----|---------|
| [CONTEXT.md](CONTEXT.md) | Project hub for agents/contributors |
| [project_docs/DOCUMENTATION_MAINTENANCE.md](project_docs/DOCUMENTATION_MAINTENANCE.md) | How to update docs after commits |
| [project_docs/lessons-learned.md](project_docs/lessons-learned.md) | Pixi / TS hard lessons |
| [project_docs/game-development-guide.md](project_docs/game-development-guide.md) | Adding a new game |
| [src/lib/pixi-engine/engineHelperDoc.md](src/lib/pixi-engine/engineHelperDoc.md) | Engine architecture |
| [src/styles/stylingGuide.md](src/styles/stylingGuide.md) | React + Pixi theming |
| [public/ASSETS.md](public/ASSETS.md) | Asset strategy |
| [AI_QUIZ_GENERATOR_SETUP.md](AI_QUIZ_GENERATOR_SETUP.md) | Gemini setup |

## License

MIT

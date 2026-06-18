# Coach Architecture

This document maps the coach implementation touched during the explanation and
visualizer work. The current pipeline has three outputs:

1. deterministic bullet points for LLM input,
2. compact visualizer JSON for the UI,
3. optional short LLM summaries focused on the most important bullet point.

## Runtime Flow

`scripts/coach-pgn.ts` parses a PGN, plays each move, asks `Coach` for an
assessment, then emits JSON per move. Each move result contains:

- `bulletPoints`: plain factual strings from observations,
- `visualizers`: compact deterministic UI JSON,
- `summary`: optional LLM output when `COACH_SUMMARY_MODEL` is set.

`Coach.createAssessment()` evaluates the current and previous positions with the
engine, classifies the move, runs all observations from
`DEFAULT_OBSERVATIONS`, and stores their output in `AssessmentNode.statements`.

`buildBulletPoints()` converts mixed observation entries into plain text.
`buildVisualizerJson()` extracts only the fields supported by board visualizers.
`Coach.createMoveSummary()` sends FEN, SAN, and bullet points to the LLM and
asks for one short focused explanation.

## Engine

`src/engine/types/EvaluateOptions.ts`

- Defines `EvaluateOptions`.
- `DEFAULT_DEPTH` is `25`.
- `scripts/coach-pgn.ts` also passes `evaluations: { depth: 25 }` explicitly.

`src/engine/Engine.ts`

- Owns UCI evaluation.
- `evaluate()` sends `go depth <depth>` or `go movetime <timeLimit>`.
- Parses `info depth`, `multipv`, `score`, and `pv` lines into `EngineLine[]`.
- Evaluations are normalized to White's perspective.

`src/engine/StockfishEngine.ts`

- Spawns Stockfish through `ProcessEngine`.
- Applies Stockfish options such as `Threads`, `Hash`, and `MultiPV`.

`src/engine/ProcessEngine.ts`

- Child-process UCI adapter.
- Constructor is `protected` so `StockfishEngine` can extend it.

## Coach Core

`src/coach/Coach.ts`

- Main orchestration class.
- `DEFAULT_ENGINE_LINES` is `4`; the constructor sets Stockfish `MultiPV` to 4.
- `getAssessmentContext()` evaluates current/previous positions and builds
  move context.
- `createAssessment()` runs observations and fills `AssessmentNode.statements`.
- `createExplanation()` is the older full-paragraph explanation path.
- `createMoveSummary()` is the new short focused LLM summary path.

`src/coach/types/assessment/context.ts`

- Defines `AssessmentContext` and `AssessmentMoveContext`.
- Holds position, move, engine lines, game stage, and move attack data.

`src/coach/types/assessment/node.ts`

- Defines `AssessmentNode`.
- `statements` is `ObservationEntry[]`, so entries can be plain strings or
  structured observations.

`src/coach/types/assessment/options.ts`

- Defines `AssessmentOptions`.
- Carries the position, move, previous position, engine evaluation options, and
  optional custom observation list.

`src/coach/types/CoachOptions.ts`

- Defines `CoachOptions`.
- Includes optional injected engine, Stockfish spawn options, database options,
  and OpenAI client options.

`src/coach/index.ts`

- Public barrel export for `wintrchess/coach`.
- Exports the coach class, assessment types, observation types, prompt helpers,
  and visualizer helpers.

## Observation Types And Visualizers

`src/coach/types/assessment/observation.ts`

- Central type definition for observation outputs.
- `ObservationEntry` is either a legacy string or a `StructuredObservation`.
- `VisualizableObservation` is the rich internal structured subset.
- `CoachVisualizerJson` is the compact UI payload:
  - `quality?: string`
  - `controlledSquares?: SquareName[]`
  - `futurePlans?: string[]`
  - `preventedMove?: string`
  - `defendedPiece?: SquareName`
  - `openedLines?: { start: SquareName; end: SquareName }[]`

`src/coach/lib/visualizers.ts`

- `buildVisualizerJson(statements)` maps rich observations to
  `CoachVisualizerJson`.
- Ignores plain text observations.
- Aggregates unique controlled squares, future SANs, and opened lines.
- Maps internal move classifications to frontend quality labels:
  `brilliant`, `good`, `blunder`, `not great`, and `book`.

`src/coach/lib/prompt.ts`

- Existing full-explanation prompt builders remain here.
- `statementText()` extracts text from strings or structured observations.
- `buildBulletPoints()` returns factual strings for LLM input.
- `buildMoveSummarySystemPrompt()` and `buildMoveSummaryUserPrompt()` build the
  focused summary prompt from FEN, SAN, and bullet points.

`src/coach/types/ExplanationOptions.ts`

- Defines prompt and explanation options.
- `MoveSummaryOptions` configures focused summaries, including `maxWords`.

## Observations

`src/coach/observations/index.ts`

- Defines `DEFAULT_OBSERVATIONS`.
- Order matters because it affects bullet order and visualizer aggregation.

`src/coach/observations/classification.ts`

- Emits `move-quality`.
- Feeds `visualizers.quality`.

`src/coach/observations/vision/central-control.ts`

- Emits `center-control`.
- Feeds `visualizers.controlledSquares`.

`src/coach/observations/plan.ts`

- Emits `future-plan`.
- Feeds `visualizers.futurePlans`.
- Uses consensus across engine PVs, not just the top line.
- Requires at least 75% support across available plan-bearing PVs, with a
  minimum of two lines.

`src/coach/observations/prevention.ts`

- Emits `prevention`.
- Feeds `visualizers.preventedMove`.
- Detects denied winning captures or checks.

`src/coach/observations/vision/scope.ts`

- Emits `opened-line`.
- Feeds `visualizers.openedLines`.
- Detects opened diagonals/files/ranks and opened queen/bishop lines.

`src/coach/observations/vision/defense.ts`

- Emits `defense`.
- Feeds `visualizers.defendedPiece` for newly defended pieces.
- Also emits structured data for pawn structure solidification.

`src/coach/observations/game-stages.ts`

- Emits `opening` and `game-stage`.
- These stay in rich observations and bullet points but are not currently
  included in compact visualizer JSON.

`src/coach/observations/piece-development.ts`

- Emits `piece-development`.
- Structured for development, undevelopment, blocked knight development, and
  fianchetto preparation.

`src/coach/observations/undefended-captures.ts`

- Emits `capture` for undefended captured pieces.

`src/coach/observations/early-queen.ts`

- Emits `queen-activity` for early queen development.

`src/coach/observations/vision/pawn-breaks.ts`

- Emits `pawn-break`.
- Structured target pawn data is available internally.

`src/coach/observations/vision/castling.ts`

- Emits `castling-availability`.
- Structured color and king square are available internally.

`src/coach/observations/surprise.ts`

- Emits `surprise` for sound engine deviations and opening theory departures.

`src/coach/observations/vision/attacks-pressure.ts`

- Still emits plain text only.
- Candidate future refactor: structure attacked square, attacking piece, victim,
  pressure type, and defenders.

`src/coach/observations/vision/pins.ts`

- Still emits plain text only.
- Candidate future refactor: structure pinner, pinned piece, target behind it,
  and absolute/relative pin type.

`src/coach/observations/test/observations.test.ts`

- Focused Vitest coverage for prevention, surprise, and consensus plan logic.

## Script

`scripts/coach-pgn.ts`

- CLI for generating coach output from a PGN string.
- Runs Stockfish with `threads: 4` and assessments at depth 25.
- Produces pretty JSON.
- Set `COACH_SUMMARY_MODEL` to call `Coach.createMoveSummary()`:
  `COACH_SUMMARY_MODEL="gpt-4.1-mini" npx tsx scripts/coach-pgn.ts "..."`

## Shared Move Context

`src/types/ContextualMove.ts`

- Defines contextual moves with moved piece and optional captured piece.
- `beforeMove()` reconstructs previous positions for observations and
  classification.

## Build Configuration And Data

`vite.config.ts`

- Library build configuration.
- Ensures the coach entry point is built and exported.

`openings.tsv`

- Opening data source used by `src/utils/openings.ts`.
- Enables opening-name observations.

`docs/explainations.md`

- Existing high-level notes about coach explanations.
- This file predates `architecture.md`; note the filename spelling.

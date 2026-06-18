# Coach Explanations

The coach explains moves in two steps:

1. Engine/context code runs observation functions and emits factual statements.
2. The LLM rewrites those statements into natural language. It is prompted not to
   invent chess facts.

So the important extension point for an openings app is the observation layer,
not the prose layer.

## Current observations

- **Move quality**: says the move is best, excellent, theory, forced, mistake,
  blunder, brilliant, critical, etc. Detection comes from engine-line comparison
  and win-percent loss in `src/classify/classify.ts`.
- **Opening/game context**: names a bundled opening if the resulting board FEN is
  known, detects the first move of the game, and notes stage changes such as
  entering the middlegame.
- **New attacks and pressure**: compares what the moved piece attacked before
  and after the move. It detects newly attacked pieces, newly hanging pieces, and
  pressure on weakly defended targets.
- **Defense**: detects when the moved piece newly defends allied pieces that were
  hanging, and when a pawn move solidifies friendly structure.
- **Pawn breaks**: detects pawn moves that attack connected enemy pawn groups,
  with a special note for central breaks.
- **Pins**: detects absolute and relative pins by checking whether a sliding
  piece attacks a piece with a king or valuable target behind it.
- **Central control**: for opening development moves, checks whether the moved
  piece attacks central squares. It also notes flank-pawn and fianchetto-style
  central control.
- **Castling availability**: detects when a move enables the opponent to castle
  on the next move.
- **Opened lines**: for opening pawn moves, detects opened diagonals toward the
  friendly king and newly opened bishops/queens.
- **Undefended captures**: detects captures of pieces that were already hanging.
- **Development**: detects normal piece development, undevelopment, edge-knight
  development, blocking natural knight development with pawns on `c3/f3/c6/f6`,
  and fianchetto preparation with `b3/g3/b6/g6`.
- **Early queen**: warns when the queen comes out early to central ranks unless
  the move is justified by winning free material.
- **Prevention/prophylaxis**: detects that the move denies the opponent a strong
  move they had beforehand. It compares the opponent's strong moves (winning
  captures or checks) in a "null move" version of the previous position with the
  moves they actually have now; anything that disappeared was prevented. See
  `src/coach/observations/prevention.ts`.
- **Surprise value**: detects unexpected-but-sound choices without any external
  popularity data. It flags a move that deviates from the engine's main lines
  while barely conceding evaluation, and a move that leaves a bundled opening
  (known opening FEN before, unknown after). See
  `src/coach/observations/surprise.ts`.
- **Future-line plans**: infers a plan from the engine's principal variation for
  the resulting position. It reports the mover's next move in the line as a
  follow-up, and flags a maneuver when the mover moves the same piece twice. See
  `src/coach/observations/plan.ts`.

## Engine

- The coach takes any `Engine` adapter. `Coach.create(opts)` spawns Stockfish
  automatically when no `engine` is given, expecting `stockfish` on the system
  PATH (override via `opts.stockfish.command`). The adapter lives in
  `src/engine/StockfishEngine.ts` and is exported from `wintrchess/engine/node`.
- Stockfish is imported lazily inside `Coach.create`, so browser consumers of
  the coach never load the Node child-process engine unless they ask for it.

## Not covered yet

- **Database-backed observations**: the prevention/surprise/plan observations are
  derived deterministically from the engine and board. They do not yet use
  external rarity, Lichess frequency, or repertoire-popularity data.

## Good integration points

- `src/coach/types/CoachOptions.ts` and
  `src/coach/types/assessment/context.ts` still have unused `database?: {}`
  placeholders for richer opening metadata (deck side, Lichess reply counts,
  known future lines), which could enrich the deterministic observations above.

## Tests

There is a Vitest suite, but it does not directly test coach observations.

- `src/classify/test/classify.test.ts` tests move classifications.
- `src/utils/test/*.test.ts` tests lower-level helpers such as attacks,
  exchanges, square sets, and trapped pieces.
- `src/coach/observations/test/observations.test.ts` tests statement output for
  the prevention, surprise, and plan observations.

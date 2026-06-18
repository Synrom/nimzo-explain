import { makeFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import { makeSquare } from "chessops";

import { getEvaluation, getWinPercentLoss } from "@/engine";
import { openings } from "@/utils";
import { Observation, ObservationEntry } from "../types/assessment/observation";

/**
 * The maximum Win% that a move may concede versus the engine's best move
 * to still be considered a sound surprise rather than an error.
 */
const SOUND_WIN_PERCENT_LOSS = 0.05;

/** The board-placement portion of a position's FEN. */
function boardKey(setup: Parameters<typeof makeFen>[0]) {
    return makeFen(setup).split(" ")[0]!;
}

/**
 * Detects the "surprise value" of a move deterministically, without an
 * external popularity database:
 *
 * - Engine deviation: the move is not one of the engine's main lines for
 *   the previous position, yet it barely concedes any evaluation. Such a
 *   move is an unexpected but sound alternative.
 * - Theory departure: in the opening, the previous position was a known
 *   opening but the resulting one is not, so the move leaves known theory.
 */
export const surprise: Observation = (ctx, lastCtx) => {
    if (!ctx.move || !lastCtx) return null;
    const statements: ObservationEntry[] = [];

    const mover = ctx.move.piece.color;

    // Engine deviation that stays sound.
    const mainLineMoves = lastCtx.engineLines
        .map(line => line.moves.at(0))
        .filter(move => move != undefined);

    const isMainLine = mainLineMoves.some(move => (
        move.from == ctx.move!.from && move.to == ctx.move!.to
    ));

    const bestEvaluation = getEvaluation(lastCtx.engineLines);
    const evaluation = getEvaluation(ctx.engineLines);

    const winPercentLoss = bestEvaluation && evaluation
        ? getWinPercentLoss(bestEvaluation, evaluation, mover)
        : undefined;

    if (
        !isMainLine
        && mainLineMoves.length > 0
        && bestEvaluation
        && evaluation
        && winPercentLoss != undefined
        && winPercentLoss <= SOUND_WIN_PERCENT_LOSS
    ) statements.push({
        type: "surprise",
        text: "This move is a surprising choice, deviating from the engine's"
            + " main lines while keeping the evaluation roughly level.",
        details: {
            kind: "engine-deviation",
            sound: true,
            winPercentLoss,
            mainLineMoves: mainLineMoves.map(move => ({
                san: makeSan(lastCtx.position, move),
                from: makeSquare(move.from),
                to: makeSquare(move.to),
                piece: move.piece.role
            }))
        }
    });

    // Departure from known opening theory.
    const previousOpening = openings[boardKey(ctx.move.lastPosition.toSetup())];

    if (
        ctx.stage == "opening"
        && ctx.move.classification != "blunder"
        && ctx.move.classification != "mistake"
        && previousOpening
        && !openings[boardKey(ctx.position.toSetup())]
    ) statements.push({
        type: "surprise",
        text: "This move leaves established opening theory.",
        details: {
            kind: "opening-theory-departure",
            previousOpening
        }
    });

    return statements;
};

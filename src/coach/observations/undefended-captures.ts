import { Observation, pieceLabel } from "@/coach";
import { isHanging } from "@/utils";
import { makeSquare } from "chessops";

export const undefendedCaptures: Observation = ctx => {
    if (!ctx.move?.captured) return null;

    const capturedHanging = isHanging(
        ctx.move.lastPosition,
        ctx.move.captured.square
    );

    return capturedHanging
        ? {
            type: "capture",
            text: `This move took an undefended ${pieceLabel(ctx.move.captured)}.`,
            details: {
                captured: {
                    piece: ctx.move.captured.role,
                    color: ctx.move.captured.color,
                    square: makeSquare(ctx.move.captured.square),
                    defended: false
                }
            }
        }
        : null;
};

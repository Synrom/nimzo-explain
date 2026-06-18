import { Chess, opposite } from "chessops";
import { makeSan } from "chessops/san";

import { ContextualMove } from "@/types";
import { evaluateExchange, getLegalMoves, withMove } from "@/utils";
import { Observation, ObservationEntry } from "../types/assessment/observation";

/** The least material an opponent capture must win to count as a threat. */
const THREAT_MATERIAL = 2;

interface Threat {
    san: string;
    type: "capture" | "check";
    value: number;
}

/**
 * Returns the strong moves available to the side to move: captures that
 * win at least `THREAT_MATERIAL` material, and checks. Keyed by a move
 * signature so two positions can be compared.
 */
function strongMoves(position: Chess): Map<string, Threat> {
    const threats = new Map<string, Threat>();

    for (const move of getLegalMoves(position)) {
        const signature = `${move.from}-${move.to}`;

        // Captures that win material with the resulting exchange.
        if (move.captured) {
            const value = evaluateExchange(
                position, move.captured.square
            ).evaluation;

            if (value >= THREAT_MATERIAL) {
                threats.set(signature, {
                    san: makeSan(position, move),
                    type: "capture",
                    value
                });
                continue;
            }
        }

        // Otherwise, moves that give check.
        if (withMove(position, move).isCheck()) threats.set(signature, {
            san: makeSan(position, move),
            type: "check",
            value: 0
        });
    }

    return threats;
}

/**
 * Detects prophylaxis: the played move denies the opponent a strong move
 * (a winning capture or a check) that was available beforehand.
 *
 * This compares the opponent's strong moves in a "null move" version of
 * the previous position (the opponent imagined to move first) with the
 * strong moves they actually have now. Anything that disappeared can only
 * be the result of the played move, so it was prevented by it.
 */
export const prevention: Observation = ctx => {
    if (!ctx.move) return null;

    // A move that itself gives check is an attack, not prophylaxis. A
    // reply to a check is forced rather than preventative.
    if (ctx.position.isCheck() || ctx.move.lastPosition.isCheck())
        return null;

    const opponent = opposite(ctx.move.piece.color);

    // The previous position with the opponent imagined to move first.
    const nullPosition = ctx.move.lastPosition.clone();
    nullPosition.turn = opponent;

    const before = strongMoves(nullPosition);
    const after = strongMoves(ctx.position);

    // Strong moves that existed before but are no longer available.
    const prevented = [...before]
        .filter(([signature]) => !after.has(signature))
        .map(([, threat]) => threat);

    if (prevented.length == 0) return null;

    const statements: ObservationEntry[] = [];

    // Report the most valuable prevented capture, if any.
    const captures = prevented
        .filter(threat => threat.type == "capture")
        .sort((a, b) => b.value - a.value);

    if (captures[0]) statements.push({
        type: "prevention",
        text: `This move prevents ${opponent} from playing ${captures[0].san},`
            + " which would have won material.",
        details: {
            preventedMove: {
                san: captures[0].san,
                type: captures[0].type,
                value: captures[0].value
            }
        }
    });

    // Otherwise, report a prevented check.
    const check = prevented.find(threat => threat.type == "check");
    if (statements.length == 0 && check) statements.push({
        type: "prevention",
        text: `This move prevents ${opponent} from playing the check ${check.san}.`,
        details: {
            preventedMove: {
                san: check.san,
                type: check.type,
                value: check.value
            }
        }
    });

    return statements;
};

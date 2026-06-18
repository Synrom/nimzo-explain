import { Chess, Color, makeSquare, Role, Square } from "chessops";
import { makeSan } from "chessops/san";

import { EngineLine } from "@/engine";
import {
    ChessMoveDetails,
    Observation,
    ObservationEntry
} from "../types/assessment/observation";

const MIN_PLAN_LINE_SUPPORT = 2;
const PLAN_LINE_SUPPORT_RATIO = 0.75;

interface PlanMove {
    san: string;
    from: number;
    to: number;
    role: Role;
}

function topLinesByIndex(engineLines: EngineLine[]) {
    const lines = new Map<number, EngineLine>();

    for (const line of engineLines) {
        const existing = lines.get(line.index);
        if (!existing || line.depth >= existing.depth) {
            lines.set(line.index, line);
        }
    }

    return [...lines.values()].sort((a, b) => a.index - b.index);
}

function moveDetails(move: PlanMove): ChessMoveDetails {
    return {
        san: move.san,
        from: makeSquare(move.from as Square),
        to: makeSquare(move.to as Square),
        piece: move.role
    };
}

function increment<T>(map: Map<T, number>, key: T) {
    map.set(key, (map.get(key) || 0) + 1);
}

function collectPlanMoves(line: EngineLine, mover: Color, ctxPosition: Chess) {
    const position = ctxPosition.clone();
    const moves: PlanMove[] = [];

    for (const move of line.moves) {
        if (move.piece.color == mover) moves.push({
            san: makeSan(position, move),
            from: move.from,
            to: move.to,
            role: move.piece.role
        });

        position.play(move);
    }

    return moves;
}

/**
 * Infers a plan from consensus across engine principal variations. A
 * future plan is only reported when it appears in multiple PVs, which
 * filters out one-line tactical noise.
 */
export const plan: Observation = ctx => {
    if (!ctx.move) return null;

    const lines = topLinesByIndex(ctx.engineLines)
        .filter(line => line.moves.length >= 2);
    if (lines.length < MIN_PLAN_LINE_SUPPORT) return null;

    const mover = ctx.move.piece.color;
    const plansByLine = lines
        .map(line => collectPlanMoves(line, mover, ctx.position))
        .filter(moves => moves.length > 0);
    if (plansByLine.length < MIN_PLAN_LINE_SUPPORT) return null;
    const requiredSupport = Math.max(
        MIN_PLAN_LINE_SUPPORT,
        Math.ceil(plansByLine.length * PLAN_LINE_SUPPORT_RATIO)
    );

    const firstMoveSupport = new Map<string, number>();
    const firstMoveBySan = new Map<string, PlanMove>();
    const maneuverSupport = new Map<string, number>();
    const maneuverByKey = new Map<string, [PlanMove, PlanMove]>();

    for (const planMoves of plansByLine) {
        const first = planMoves[0]!;
        increment(firstMoveSupport, first.san);
        firstMoveBySan.set(first.san, first);

        const seenManeuvers = new Set<string>();
        for (let i = 0; i < planMoves.length - 1; i++) {
            const start = planMoves[i]!;
            const next = planMoves.slice(i + 1)
                .find(move => move.from == start.to);
            if (!next) continue;

            const key = `${start.san}|${next.san}`;
            if (seenManeuvers.has(key)) continue;

            seenManeuvers.add(key);
            increment(maneuverSupport, key);
            maneuverByKey.set(key, [start, next]);
        }
    }

    const statements: ObservationEntry[] = [];

    const commonFirst = [...firstMoveSupport]
        .filter(([, count]) => count >= requiredSupport)
        .sort((a, b) => b[1] - a[1])
        .map(([san]) => firstMoveBySan.get(san))
        .find(move => move != undefined);

    if (commonFirst) statements.push({
        type: "future-plan",
        text: `A common follow-up plan for ${mover} is to play ${commonFirst.san}.`,
        details: {
            chessMoves: [moveDetails(commonFirst)]
        }
    });

    const commonManeuver = [...maneuverSupport]
        .filter(([, count]) => count >= requiredSupport)
        .sort((a, b) => b[1] - a[1])
        .map(([key]) => maneuverByKey.get(key))
        .find(maneuver => maneuver != undefined);

    if (commonManeuver) {
        const [first, next] = commonManeuver;
        statements.push({
            type: "future-plan",
            text: `A plan for ${mover} is to maneuver the ${first.role}`
                + ` to ${makeSquare(next.to)} (${first.san}, then ${next.san}).`,
            details: {
                chessMoves: [moveDetails(first), moveDetails(next)]
            }
        });
    }

    return statements.length > 0 ? statements : null;
};

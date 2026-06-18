import { expect, test, describe } from "vitest";
import { Chess, NormalMove } from "chessops";
import { parseSan } from "chessops/san";

import { contextualizeMove } from "@/types";
import { chessFromFen, withMove } from "@/utils";
import { Classification } from "@/classify";
import { EngineLine, Evaluation } from "@/engine";
import { AssessmentContext, AssessmentMoveContext } from "@/coach";
import { ObservationEntry } from "@/coach";

import { prevention } from "../prevention";
import { surprise } from "../surprise";
import { plan } from "../plan";

function observationText(statement: ObservationEntry | null | undefined) {
    return typeof statement == "string" ? statement : statement?.text;
}

function makeMoveContext(
    fen: string,
    san: string,
    classification: Classification = "best"
): { move: AssessmentMoveContext; position: Chess } {
    const lastPosition = chessFromFen(fen);
    const move = contextualizeMove(
        lastPosition,
        parseSan(lastPosition, san) as NormalMove
    );

    return {
        move: {
            ...move,
            classification,
            lastPosition,
            attackMoves: [],
            lastAttackMoves: []
        },
        position: withMove(lastPosition, move)
    };
}

/** Build an engine line, contextualizing a SAN principal variation. */
function makeLine(
    position: Chess,
    sans: string[],
    evaluation: Evaluation = { type: "cp", value: 30 },
    index = 1
): EngineLine {
    const cursor = position.clone();
    const moves = sans.map(san => {
        const move = contextualizeMove(
            cursor, parseSan(cursor, san) as NormalMove
        );
        cursor.play(move);
        return move;
    });

    return { depth: 20, index, moves, evaluation };
}

describe("prevention observation", () => {
    test("detects a denied winning capture", () => {
        // Black bishop on b7 eyes the undefended knight on f3. Moving the
        // knight away denies Bxf3.
        const { move, position } = makeMoveContext(
            "6k1/1b6/8/8/8/4PNP1/P6P/6K1 w - - 0 1",
            "Nd4"
        );

        const ctx = {
            position, move, stage: "middlegame", engineLines: []
        } as unknown as AssessmentContext;

        const result = prevention(ctx);
        const statements = [result].flat() as ObservationEntry[];

        expect(statements.some(s =>
            /prevents black from playing Bxf3/.test(observationText(s) || "")
        )).toBe(true);
    });

    test("reports nothing when no threat is denied", () => {
        const { move, position } = makeMoveContext(
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
            "Nf3"
        );

        const ctx = {
            position, move, stage: "opening", engineLines: []
        } as unknown as AssessmentContext;

        expect([prevention(ctx)].flat().filter(Boolean)).toHaveLength(0);
    });
});

describe("surprise observation", () => {
    test("flags a sound deviation from the engine's main lines", () => {
        const fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
        const { move, position } = makeMoveContext(fen, "a3", "okay");
        const last = chessFromFen(fen);

        const ctx = {
            position, move, stage: "middlegame",
            engineLines: [makeLine(position, [], { type: "cp", value: 25 })]
        } as unknown as AssessmentContext;

        const lastCtx = {
            position: last, stage: "middlegame",
            engineLines: [
                makeLine(last, ["e4"], { type: "cp", value: 30 }, 1),
                makeLine(last, ["d4"], { type: "cp", value: 20 }, 2)
            ]
        } as unknown as AssessmentContext;

        expect(([surprise(ctx, lastCtx)].flat() as ObservationEntry[]).some(s =>
            /surprising choice/.test(observationText(s) || "")
        )).toBe(true);
    });

    test("flags leaving established opening theory", () => {
        // Amar Opening (1.Nh3), black to move, then a non-theory reply.
        const fen =
            "rnbqkbnr/pppppppp/8/8/8/7N/PPPPPPPP/RNBQKB1R b KQkq - 1 1";
        const { move, position } = makeMoveContext(fen, "e5", "okay");
        const last = chessFromFen(fen);

        const ctx = {
            position, move, stage: "opening",
            engineLines: [makeLine(position, [], { type: "cp", value: 0 })]
        } as unknown as AssessmentContext;

        // Make the played move the engine main line so only theory fires.
        const lastCtx = {
            position: last, stage: "opening",
            engineLines: [makeLine(last, ["e5"], { type: "cp", value: 0 })]
        } as unknown as AssessmentContext;

        const statements = [surprise(ctx, lastCtx)].flat() as ObservationEntry[];
        expect(statements.some(s =>
            /leaves established opening theory/.test(observationText(s) || "")
        )).toBe(true);
        expect(statements.some(s =>
            /surprising choice/.test(observationText(s) || "")
        )).toBe(false);
    });
});

describe("plan observation", () => {
    test("infers a follow-up and a maneuver from consensus across engine lines", () => {
        const { move, position } = makeMoveContext(
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
            "e4"
        );

        const ctx = {
            position, move, stage: "opening",
            engineLines: [
                makeLine(position, ["e5", "Nf3", "Nc6", "Nxe5"], undefined, 1),
                makeLine(position, ["e5", "Nf3", "Nf6", "Nxe5"], undefined, 2),
                makeLine(position, ["e5", "Nf3", "d6", "Nxe5"], undefined, 3)
            ]
        } as unknown as AssessmentContext;

        const statements = [plan(ctx)].flat() as ObservationEntry[];

        expect(statements.some(s =>
            /follow-up plan for white is to play Nf3/
                .test(observationText(s) || "")
        )).toBe(true);
        expect(statements.some(s =>
            /maneuver the knight to e5/.test(observationText(s) || "")
        )).toBe(true);
    });
});

import "./iterator-polyfill.js";

import { parsePgn, startingPosition } from "chessops/pgn";
import { parseSan } from "chessops/san";
import { makeFen } from "chessops/fen";
import { Chess, makeSquare } from "chessops";

import { buildBulletPoints, buildVisualizerJson, Coach } from "../src/coach";
import { contextualizeMove } from "../src/types";
import { chessFromFen } from "../src/utils";

const pgnInput = process.argv[2];

if (!pgnInput) {
    console.error('Usage: npx tsx scripts/coach-pgn.ts "<PGN>"');
    console.error('Example: npx tsx scripts/coach-pgn.ts "1. e4 e5 2. Nf3 Nc6"');
    process.exit(1);
}

const pgn = pgnInput.endsWith("*") ? pgnInput : pgnInput + " *";
const [game] = parsePgn(pgn);

if (!game) {
    console.error("Failed to parse PGN");
    process.exit(1);
}

let position: Chess;
try {
    position = chessFromFen(
        makeFen(startingPosition(game.headers).unwrap().toSetup())
    );
} catch {
    console.error("Could not determine starting position from PGN headers");
    process.exit(1);
}

const coach = await Coach.create({
    stockfish: { threads: 4 },
    llm: {
        apiKey: process.env.OPENAI_API_KEY || "sk-placeholder",
        baseURL: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"
    }
});

const summaryModel = process.env.COACH_SUMMARY_MODEL;

let moveNumber = 1;
let isWhiteMove = true;
const results = [];

for (const node of game.moves.mainline()) {
    const san = node.san;
    const move = parseSan(position, san);

    if (!move) {
        console.error(`Illegal move: ${san} at position ${makeFen(position.toSetup())}`);
        break;
    }

    const lastPosition = position.clone();
    const ctxMove = contextualizeMove(position, move);
    position.play(ctxMove);

    const colorName = isWhiteMove ? "White" : "Black";
    const result = {
        moveNumber,
        ply: isWhiteMove ? "white" : "black",
        san,
        color: colorName,
        move: {
            san,
            from: makeSquare(ctxMove.from),
            to: makeSquare(ctxMove.to),
            piece: ctxMove.piece.role
        },
        fen: makeFen(position.toSetup()),
        bulletPoints: [] as string[],
        visualizers: {}
    };

    try {
        const assessment = await coach.createAssessment({
            position: position.clone(),
            lastPosition,
            move: ctxMove,
            evaluations: { depth: 25 },
            logs: false
        });

        result.bulletPoints = buildBulletPoints(assessment.statements);
        result.visualizers = buildVisualizerJson(assessment.statements);

        if (summaryModel) {
            result.summary = await coach.createMoveSummary(assessment, {
                model: summaryModel,
                maxWords: 35
            });
        }
    } catch (err: any) {
        result.visualizers = {
            error: err.message || String(err),
            fen: makeFen(position.toSetup()),
            stack: err.stack
        };
    }

    results.push(result);

    if (!isWhiteMove) moveNumber++;
    isWhiteMove = !isWhiteMove;
}

coach.engine.terminate();
console.log(JSON.stringify(results, null, 2));

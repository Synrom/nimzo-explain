import {
    attacks,
    Board,
    Color,
    makeSquare,
    parseSquare,
    ray,
    Square,
    SquareSet
} from "chessops";

import {
    LineKind,
    Observation,
    ObservationEntry,
    OpenedLineDetails,
    pieceLabel
} from "@/coach";

function squareFile(square: Square) {
    return square % 8;
}

function squareRank(square: Square) {
    return Math.floor(square / 8);
}

function lineEnd(start: Square, through: Square) {
    const fileDelta = squareFile(through) - squareFile(start);
    const rankDelta = squareRank(through) - squareRank(start);

    const fileStep = Math.sign(fileDelta);
    const rankStep = Math.sign(rankDelta);
    const isDiagonal = Math.abs(fileDelta) == Math.abs(rankDelta);
    const isFile = fileDelta == 0;
    const isRank = rankDelta == 0;

    if (!isDiagonal && !isFile && !isRank) return null;

    let file = squareFile(start);
    let rank = squareRank(start);

    while (
        file + fileStep >= 0
        && file + fileStep <= 7
        && rank + rankStep >= 0
        && rank + rankStep <= 7
    ) {
        file += fileStep;
        rank += rankStep;
    }

    const kind: LineKind = isDiagonal ? "diagonal" : isFile ? "file" : "rank";

    return {
        kind,
        start: makeSquare(start),
        end: makeSquare((rank * 8 + file) as Square)
    };
}

function kingLine(colour: Color) {
    const kingSquare = Board.default().kingOf(colour);
    if (kingSquare == undefined) return;

    return ray(kingSquare, colour == "white"
        ? parseSquare("g3") : parseSquare("g6")
    ).without(kingSquare);
}

export const scope: Observation = ctx => {
    if (ctx.move?.piece.role != "pawn") return null;
    if (ctx.stage != "opening") return null;
    const statements: ObservationEntry[] = [];

    // Dangerous pawn moves that open lines to the king
    const king = ctx.position.board.kingOf(ctx.move.piece.color);
    const fullKingLine = kingLine(ctx.move.piece.color);
    const kingLineSquares = fullKingLine
        ?.intersect(ctx.position.board.occupied);

    if (
        king != undefined
        &&
        king == Board.default().kingOf(ctx.move.piece.color)
        && kingLineSquares?.isEmpty()
    ) {
        const squares = fullKingLine ? [...fullKingLine] : [];
        statements.push({
            type: "opened-line",
            text: "This move opens a dangerous diagonal to the king.",
            details: {
                openedLines: [{
                    kind: "diagonal",
                    start: makeSquare(king),
                    end: makeSquare(squares.at(-1) ?? king),
                    target: "king"
                }]
            }
        });
    }

    // Pawn moves that open up bishops / queens
    const homeSnipers = ctx.position.board.bishopsAndQueens()
        .intersect(SquareSet.backrank(ctx.move.piece.color));

    const lastBoard = ctx.move.lastPosition.board;
    const openedPieces: {
        piece: string;
        openedLine?: OpenedLineDetails | null;
    }[] = [];

    for (const square of homeSnipers) {
        const homeSniper = ctx.position.board.get(square);
        if (!homeSniper) continue;

        if (
            attacks(homeSniper, square, ctx.position.board.occupied).size()
            >= (attacks(homeSniper, square, lastBoard.occupied).size() + 2)
        ) openedPieces.push({
            piece: pieceLabel({ ...homeSniper, square }),
            openedLine: lineEnd(square, ctx.move.from)
        });
    }

    if (openedPieces.length > 0) {
        const pieces = openedPieces.map(piece => piece.piece);
        statements.push({
            type: "opened-line",
            text: `This move opens up the ${pieces.join(" and ")}.`,
            details: {
                pieces,
                openedLines: openedPieces
                    .map(piece => piece.openedLine)
                    .filter(line => line != null)
            }
        });
    }

    return statements;
};

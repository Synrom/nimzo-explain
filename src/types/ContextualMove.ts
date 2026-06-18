import { Chess, NormalMove, opposite, Piece } from "chessops";

import { Classification } from "@/classify";
import { getEnPassantedPawn, isEnPassant } from "@/utils";
import { LocatedPiece } from "./LocatedPiece";

/** A move with the context of the position it was played in. */
export interface ContextualMove extends NormalMove {
    /** The piece that was moved. */
    piece: Piece;
    /**
     * The piece, if any, that was captured. Its `square` will 
     * differ from `to` for en passant captures.
     */
    captured?: LocatedPiece;
}

/** A contextual move with a definite capture. */
export interface ContextualCapture extends ContextualMove {
    captured: LocatedPiece;
}

export interface ClassifiedMove extends ContextualMove {
    /** e.g. `brilliant`, `blunder`, `theory` etc. */
    classification: Classification;
}

/** Contextualize a move given a position and the move applied to it. */
export function contextualizeMove(
    position: Chess,
    move: NormalMove,
    enforceLegal = true
): ContextualMove {
    if (enforceLegal && !position.isLegal(move))
        throw new Error("illegal move.");

    const piece = position.board.get(move.from);
    if (!piece) throw new Error("piece not found.");

    const destOccupant = position.board.get(move.to);
    const captured = getEnPassantedPawn(position, move)
        || (destOccupant && { ...destOccupant, square: move.to });

    return { ...move, piece, captured };
}

/**
 * Undo a contextual move from a position and return the
 * previous position.
 */
export function beforeMove(
    position: Chess,
    move: ContextualMove
) {
    const copy = position.clone();

    const fromRank = Math.floor(move.from / 8);
    const toRank = Math.floor(move.to / 8);

    if (
        move.piece.role === "king"
        && fromRank === toRank
        && Math.abs(move.to - move.from) > 1
    ) {
        const direction = move.to > move.from ? 1 : -1;
        const kingActual = (move.from + 2 * direction) as number;
        const rookActual = (move.from + 1 * direction) as number;

        const king = copy.board.take(kingActual);
        if (king) copy.board.set(move.from, king);

        const rook = copy.board.take(rookActual);
        if (rook) copy.board.set(move.to, rook);

        copy.turn = opposite(copy.turn);

        return copy;
    }

    const movedPiece = copy.board.take(move.to);
    if (!movedPiece) return position;

    copy.board.set(move.from, {
        ...movedPiece,
        role: move.promotion ? "pawn" : movedPiece.role
    });

    if (move.captured)
        copy.board.set(move.captured.square, move.captured);

    copy.turn = opposite(copy.turn);

    if (isEnPassant(copy, move)) copy.epSquare = move.to;
    
    return copy;
}
import { attacks, Color, makeSquare, Role } from "chessops";

import { Observation, ObservationEntry, pieceLabel } from "@/coach";
import { isHanging, rank } from "@/utils";

export const defense: Observation = ({ move, position }) => {
    if (!move) return null;
    const statements: ObservationEntry[] = [];

    const visibleAllies = attacks(
        move.piece, move.to, position.board.occupied
    ).intersect(position.board[move.piece.color]);

    // Pawn moves that solidify the structure
    if (
        move.piece.role == "pawn"
        && rank(2, move.piece.color).has(move.to)
        && visibleAllies.size() > 0
    ) statements.push({
        type: "defense",
        text: `This move solidifies ${move.piece.color}'s structure.`,
        details: {
            effect: "solidifies-structure",
            color: move.piece.color,
            square: makeSquare(move.to)
        }
    });

    // Pieces that are defended (no longer hanging) through this move
    const defendedAllies: {
        label: string;
        piece: Role;
        color: Color;
        square: ReturnType<typeof makeSquare>;
    }[] = [];
    for (const allySquare of visibleAllies) {
        const ally = position.board.get(allySquare);
        if (!ally) continue;

        const beforeHanging = isHanging(move.lastPosition, allySquare);
        const afterHanging = isHanging(position, allySquare);

        if (beforeHanging && !afterHanging) defendedAllies.push({
            label: pieceLabel({ ...ally, square: allySquare }),
            piece: ally.role,
            color: ally.color,
            square: makeSquare(allySquare)
        });
    }

    if (defendedAllies.length > 0) statements.push(
        {
            type: "defense",
            text: `This move defends the: ${
                defendedAllies.map(ally => ally.label).join(", ")
            }.`,
            details: {
                effect: "defends-pieces",
                pieces: defendedAllies
            }
        }
    );

    return statements;
};

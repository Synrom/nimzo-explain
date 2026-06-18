import type { Color, Role } from "chessops";

import type { Classification } from "@/classify";
import type { GameStage } from "@/utils";
import type { AssessmentContext } from "./context";

export type BoardFile = "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h";
export type BoardRank = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8";
export type SquareName = `${BoardFile}${BoardRank}`;
export type LineKind = "diagonal" | "file" | "rank";

export interface ObservationStatement<Type extends string, Details = undefined> {
    type: Type;
    text: string;
    details: Details;
}

export interface ChessMoveDetails {
    san: string;
    from: SquareName;
    to: SquareName;
    piece: Role;
}

export interface PieceSquareDetails {
    piece: Role;
    color: Color;
    square: SquareName;
}

export interface OpenedLineDetails {
    kind: LineKind;
    start: SquareName;
    end: SquareName;
    target?: "king";
}

export interface CoachVisualizerJson {
    quality?: string;
    controlledSquares?: SquareName[];
    futurePlans?: string[];
    preventedMove?: string;
    defendedPiece?: SquareName;
    openedLines?: {
        start: SquareName;
        end: SquareName;
    }[];
}

export type MoveQualityObservation = ObservationStatement<
    "move-quality",
    {
        quality: Classification;
        description: string;
    }
>;

export type CenterControlObservation = ObservationStatement<
    "center-control",
    {
        controlledSquares: SquareName[];
    }
>;

export type FuturePlanObservation = ObservationStatement<
    "future-plan",
    {
        chessMoves: ChessMoveDetails[];
    }
>;

export type OpenedLineObservation = ObservationStatement<
    "opened-line",
    {
        openedLines: OpenedLineDetails[];
        pieces?: string[];
    }
>;

export type PreventionObservation = ObservationStatement<
    "prevention",
    {
        preventedMove: {
            san: string;
            type: "capture" | "check";
            value: number;
        };
    }
>;

export type OpeningObservation = ObservationStatement<
    "opening",
    {
        name: string;
        fullName: string;
    }
>;

export type GameStageObservation = ObservationStatement<
    "game-stage",
    | {
        event: "game-start";
        stage: GameStage;
    }
    | {
        event: "stage-transition";
        from: GameStage;
        to: GameStage;
    }
>;

export type PieceDevelopmentObservation = ObservationStatement<
    "piece-development",
    | {
        effect: "blocks-development";
        piece: Role;
        blockedSquare: SquareName;
        knightSquare: SquareName;
    }
    | {
        effect: "prepares-fianchetto";
        piece: "bishop";
        bishopSquare: SquareName;
        preparationSquare: SquareName;
    }
    | {
        effect: "develops-piece";
        piece: Role;
        square: SquareName;
        moreActive: boolean;
        edgeKnight: boolean;
    }
    | {
        effect: "undevelops-piece";
        piece: Role;
        square: SquareName;
    }
>;

export type DefenseObservation = ObservationStatement<
    "defense",
    | {
        effect: "solidifies-structure";
        color: Color;
        square: SquareName;
    }
    | {
        effect: "defends-pieces";
        pieces: (PieceSquareDetails & { label: string })[];
    }
>;

export type CastlingAvailabilityObservation = ObservationStatement<
    "castling-availability",
    {
        color: Color;
        kingSquare: SquareName;
        available: boolean;
    }
>;

export type PawnBreakObservation = ObservationStatement<
    "pawn-break",
    {
        central: boolean;
        targets: PieceSquareDetails[];
    }
>;

export type CaptureObservation = ObservationStatement<
    "capture",
    {
        captured: PieceSquareDetails & {
            defended: boolean;
        };
    }
>;

export type QueenActivityObservation = ObservationStatement<
    "queen-activity",
    {
        issue: "early-queen";
        square: SquareName;
    }
>;

export type SurpriseObservation = ObservationStatement<
    "surprise",
    | {
        kind: "engine-deviation";
        sound: boolean;
        winPercentLoss: number;
        mainLineMoves: ChessMoveDetails[];
    }
    | {
        kind: "opening-theory-departure";
        previousOpening: string;
    }
>;

export interface TextObservation {
    type: "text";
    text: string;
}

export type VisualizableObservation =
    | MoveQualityObservation
    | CenterControlObservation
    | FuturePlanObservation
    | OpenedLineObservation
    | PreventionObservation
    | OpeningObservation
    | GameStageObservation
    | PieceDevelopmentObservation
    | DefenseObservation
    | CastlingAvailabilityObservation
    | PawnBreakObservation
    | CaptureObservation
    | QueenActivityObservation
    | SurpriseObservation;

export type StructuredObservation =
    | VisualizableObservation
    | TextObservation;

export type ObservationEntry = string | StructuredObservation;

export type ObservationResult = ObservationEntry | ObservationEntry[] | null;

export type Observation = (
    ctx: AssessmentContext,
    lastCtx?: AssessmentContext
) => ObservationResult | Promise<ObservationResult>;

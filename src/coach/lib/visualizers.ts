import {
    CoachVisualizerJson,
    ObservationEntry
} from "../types/assessment/observation";
import { Classification } from "@/classify";

const frontendQualityLabels: Record<Classification, string> = {
    brilliant: "brilliant",
    critical: "good",
    best: "good",
    excellent: "good",
    okay: "good",
    inaccuracy: "not great",
    mistake: "not great",
    blunder: "blunder",
    miss: "not great",
    theory: "book",
    forced: "good",
    risky: "not great"
};

function pushUnique<T>(items: T[] | undefined, item: T) {
    if (!items) return [item];
    if (!items.includes(item)) items.push(item);
    return items;
}

/**
 * Converts rich coach observations into the compact JSON payload consumed by
 * board/UI visualizers. Plain text observations are intentionally ignored.
 */
export function buildVisualizerJson(
    statements: ObservationEntry[]
): CoachVisualizerJson {
    const visualizers: CoachVisualizerJson = {};

    for (const statement of statements) {
        if (typeof statement == "string") continue;

        switch (statement.type) {
            case "move-quality":
                visualizers.quality = frontendQualityLabels[
                    statement.details.quality
                ];
                break;

            case "center-control":
                for (const square of statement.details.controlledSquares) {
                    visualizers.controlledSquares = pushUnique(
                        visualizers.controlledSquares,
                        square
                    );
                }
                break;

            case "future-plan":
                for (const move of statement.details.chessMoves) {
                    visualizers.futurePlans = pushUnique(
                        visualizers.futurePlans,
                        move.san
                    );
                }
                break;

            case "prevention":
                visualizers.preventedMove = statement.details.preventedMove.san;
                break;

            case "defense":
                if (statement.details.effect == "defends-pieces") {
                    visualizers.defendedPiece ??= statement.details.pieces[0]?.square;
                }
                break;

            case "opened-line":
                for (const line of statement.details.openedLines) {
                    visualizers.openedLines ??= [];
                    if (!visualizers.openedLines.some(existing => (
                        existing.start == line.start && existing.end == line.end
                    ))) visualizers.openedLines.push({
                        start: line.start,
                        end: line.end
                    });
                }
                break;
        }
    }

    return visualizers;
}

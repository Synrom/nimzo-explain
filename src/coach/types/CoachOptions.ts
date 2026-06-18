import { ClientOptions } from "openai";

import { Engine } from "@/engine";
import type { StockfishEngineOptions } from "@/engine/StockfishEngine";

export interface CoachOptions {
    /**
     * Chess engine adapter with which to evaluate positions. If omitted,
     * use {@link Coach.create} to spawn Stockfish automatically.
     */
    engine?: Engine;
    /**
     * Options for the Stockfish engine spawned by {@link Coach.create}
     * when no `engine` is provided. Ignored if `engine` is set.
     */
    stockfish?: StockfishEngineOptions;
    /** Options for an openings database to aid analysis. */
    database?: {}
    /** Options for OpenAI API client for LLM that produces explanations. */
    llm?: ClientOptions;
}

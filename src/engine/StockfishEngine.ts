import { ProcessEngine } from "./ProcessEngine";

export interface StockfishEngineOptions {
    /**
     * Command used to spawn the Stockfish process. Defaults to
     * `stockfish`, expecting it to be available on the system PATH.
     */
    command?: string;
    /** Number of CPU threads Stockfish may use. */
    threads?: number;
    /** Size of the transposition table hash, in megabytes. */
    hash?: number;
    /** Number of principal variations to report. */
    multiPv?: number;
}

/**
 * Engine adapter that spawns Stockfish as a child process. This is a thin
 * convenience over {@link ProcessEngine} that applies common Stockfish
 * options and waits for the engine to be ready.
 *
 * @example
 * const engine = await StockfishEngine.create({ threads: 4 });
 * const coach = new Coach({ engine });
 */
export class StockfishEngine extends ProcessEngine {
    static async create(opts: StockfishEngineOptions | string = {}) {
        const options = typeof opts == "string" ? { command: opts } : opts;
        const engine = await ProcessEngine.create(options.command ?? "stockfish");

        if (options.threads != undefined) engine.setThreadCount(options.threads);
        if (options.hash != undefined) engine.setOption("Hash", options.hash);
        if (options.multiPv != undefined) engine.setLineCount(options.multiPv);

        await engine.waitForReady();

        return engine;
    }
}

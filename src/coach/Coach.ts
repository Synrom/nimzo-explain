import { OpenAI } from "openai";
import { makeFen } from "chessops/fen";

import { beforeMove } from "@/types";
import { getAttackMoves, getGameStage } from "@/utils";
import { Engine, getEvaluation } from "@/engine";
import { classify } from "@/classify";
import { CoachOptions } from "./types/CoachOptions";
import {
    AssessmentContext,
    AssessmentContextResult
} from "./types/assessment/context";
import {
    AssessmentOptions,
    RecursiveAssessmentOptions
} from "./types/assessment/options";
import { AssessmentNode } from "./types/assessment/node";
import {
    ExplanationOptions,
    MoveSummaryOptions,
    RawResponseExplanationOptions
} from "./types/ExplanationOptions";
import {
    buildMoveSummarySystemPrompt,
    buildMoveSummaryUserPrompt,
    buildSystemPrompt,
    buildUserPrompt
} from "./lib/prompt";
import { ExplanationToken, tokenizeExplanation } from "./lib/explanation";
import { DEFAULT_OBSERVATIONS } from "./observations";

const DEFAULT_ENGINE_LINES = 4;

export class Coach {
    engine: Engine;
    llm: OpenAI;

    constructor(opts: CoachOptions) {
        if (!opts.engine) throw new Error(
            "no engine provided; use Coach.create() to spawn Stockfish"
            + " automatically, or pass an engine."
        );

        this.engine = opts.engine;
        this.llm = new OpenAI(opts.llm);

        this.engine.setOption("MultiPV", DEFAULT_ENGINE_LINES);
    }

    /**
     * Create a coach, spawning Stockfish as the engine when one is not
     * provided. Stockfish is expected on the system PATH unless a custom
     * command is given via `opts.stockfish.command`.
     */
    static async create(opts: CoachOptions = {}) {
        if (opts.engine) return new Coach(opts);

        // Imported dynamically so browser consumers of the coach never
        // load the Node child process engine unless they ask for it.
        const { StockfishEngine } = await import("@/engine/StockfishEngine");
        const engine = await StockfishEngine.create(opts.stockfish);

        return new Coach({ ...opts, engine });
    }

    /**
     * Produce context to be used by observations. Some information
     * requires context from the last position; pass a `lastContext`
     * if you have this on hand, otherwise it can be recalculated.
     */
    async getAssessmentContext(
        opts: Omit<AssessmentOptions, "observations">,
        lastContextCache?: AssessmentContext
    ): Promise<AssessmentContextResult> {
        // Get engine lines
        this.engine.setPosition(opts.position);
        const lines = await this.engine.evaluate(opts.evaluations);

        // Setup a contexts result
        const contexts: AssessmentContextResult = {
            current: {
                position: opts.position,
                engineLines: lines,
                stage: getGameStage(opts.position.board)
            },
            last: opts.move && lastContextCache
        };

        // Generate a last context if a cache is not provided
        if (!opts.move) return contexts;
        const lastPosition = opts.lastPosition
            || beforeMove(opts.position, opts.move);
        
        contexts.last ??= (await this.getAssessmentContext({
            evaluations: opts.evaluations,
            position: lastPosition
        })).current;
        
        // Get move related context, comparing with the last context
        const lastEvaluation = getEvaluation(contexts.last.engineLines);
        const evaluation = getEvaluation(lines);
        if (!lastEvaluation || !evaluation)
            throw new Error("engine produced invalid or no lines.");

        const fromRank = Math.floor(opts.move.from / 8);
        const toRank = Math.floor(opts.move.to / 8);
        const isCastling = opts.move.piece.role === "king"
            && fromRank === toRank
            && Math.abs(opts.move.to - opts.move.from) > 1;

        const movedPieceSquare = isCastling
            ? opts.move.from + 2 * (opts.move.to > opts.move.from ? 1 : -1)
            : opts.move.to;

        contexts.current.move = {
            ...opts.move,
            lastPosition: lastPosition,
            lastAttackMoves: getAttackMoves(
                lastPosition, opts.move.from
            ),
            attackMoves: getAttackMoves(opts.position, movedPieceSquare),
            classification: classify({
                position: lastPosition,
                move: opts.move,
                engineLines: {
                    current: lines,
                    previous: contexts.last.engineLines
                }
            })
        };

        return contexts;
    }

    /**
     * Produce context and execute observations on a position.
     * Context from the last position can be calculated or reused.
     */
    async createAssessment(
        opts: AssessmentOptions,
        nodeOpts?: {
            isSource?: boolean;
            parentNode?: AssessmentNode;
        }
    ): Promise<AssessmentNode> {
        const log = (msg: string) => opts.logs && console.log(msg);

        const startTime = performance.now();
        log(`assessing ${makeFen(opts.position.toSetup())}`);

        // Generate required context for observations
        const contexts = await this.getAssessmentContext(
            opts, nodeOpts?.parentNode?.context
        );

        log("generated current context" + (
            nodeOpts?.parentNode?.context ? "." : " and last context."
        ));

        // Construct node objects with these contexts
        const node: AssessmentNode = {
            parent: nodeOpts?.parentNode,
            children: [],
            isSource: nodeOpts?.isSource ?? true,
            context: contexts.current,
            statements: []
        };

        node.parent ??= contexts.last && {
            children: [node],
            isSource: false,
            context: contexts.last,
            statements: []
        };

        // Execute observations and apply statements to node
        const observations = opts.observations || DEFAULT_OBSERVATIONS;
        const results = observations.map(async (obs, index) => {
            const result = await obs(contexts.current, contexts.last);

            log(
                `executed ${++index} of ${observations.length} `
                + `observations: ${JSON.stringify(result)}`
            );

            return result;
        });

        node.statements = (await Promise.all(results))
            .filter(res => res != null).flat();

        // Report time elapsed and finalise
        const elapsed = (performance.now() - startTime) / 1000;
        log(`assessement complete (${elapsed.toFixed(3)}s)`);

        return node;
    }

    /**
     * Create an assessment on a given position, and recurse into
     * other variations that are deemed relevant. Returns a tree of
     * explored positions and their assessments.
     */
    async createRecursiveAssessment(opts: RecursiveAssessmentOptions) {
        // const rootAssessment = await this.createAssessment(opts);

        throw new Error("not implemented yet.");
    }

    /** Given an assessment, generate a natural language explanation. */
    async createExplanation<Opts extends ExplanationOptions>(
        rootNode: AssessmentNode,
        opts: Opts
    ) {
        const log = (msg: string) => opts.logs && console.log(msg);
        const startTime = performance.now();

        log([
            "generating explanation for root node",
            `\tposition: ${makeFen(rootNode.context.position.toSetup())}`,
            `\tmodel: ${opts.model}`,
            `\tpersonality: ${opts.personality}`
        ].join("\n"));

        const completion = await this.llm.chat.completions.create({
            model: opts.model,
            messages: [{
                role: "system",
                content: buildSystemPrompt(opts)
            }, {
                role: "user",
                content: buildUserPrompt(rootNode)
            }],
            temperature: opts.temperature || 1
        });

        const explanation = completion.choices[0]?.message.content || "";
        if (!explanation) {
            log("failed to generate explanation");
            throw new Error("failed to generate explanation.");
        }

        const elapsed = (performance.now() - startTime) / 1000;
        log(`successfully generated explanation (${elapsed.toFixed(3)}s)`);

        type Result = Opts extends RawResponseExplanationOptions
            ? string : ExplanationToken[];

        return (opts.rawResponse
            ? explanation
            : tokenizeExplanation(explanation)
        ) as Result;
    }

    /**
     * Given a move assessment, generate a short focused explanation for UI
     * display. Unlike `createExplanation`, this asks the model to choose the
     * most important bullet point instead of combining every observation.
     */
    async createMoveSummary(
        node: AssessmentNode,
        opts: MoveSummaryOptions
    ) {
        if (!node.context.move)
            throw new Error("cannot summarize an assessment without a move.");

        const log = (msg: string) => opts.logs && console.log(msg);
        const startTime = performance.now();

        log([
            "generating focused move summary",
            `\tposition: ${makeFen(node.context.position.toSetup())}`,
            `\tmodel: ${opts.model}`
        ].join("\n"));

        const completion = await this.llm.chat.completions.create({
            model: opts.model,
            messages: [{
                role: "system",
                content: buildMoveSummarySystemPrompt(opts)
            }, {
                role: "user",
                content: buildMoveSummaryUserPrompt(node)
            }],
            temperature: opts.temperature ?? 0.4
        });

        const summary = completion.choices[0]?.message.content?.trim() || "";
        if (!summary) {
            log("failed to generate focused move summary");
            throw new Error("failed to generate focused move summary.");
        }

        const elapsed = (performance.now() - startTime) / 1000;
        log(`successfully generated focused move summary (${elapsed.toFixed(3)}s)`);

        return summary;
    }
}

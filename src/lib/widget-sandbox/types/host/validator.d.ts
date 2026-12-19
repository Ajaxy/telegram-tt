import { type CssEnv, type Diag } from './css-sanitizer';
import { type AnimRecord, type CanvasCmd, type Query, type RenderOp } from '../shared/protocol';
export declare function textWork(text: string): number;
export declare function chargesChurn(text: string): boolean;
/**
 * The allowlists, limits and placeholder this validator enforces, as data, so a
 * native host's own node model (Swift `NativeValidator`) applies the same rules
 * from one source of truth instead of a copy.
 */
export type ValidatorPolicy = 'compat' | 'strict';
/**
 * `stop`: a counted cap stops the widget (strict) instead of dropping the op with a diagnostic (compat);
 * `maxCssRules` / `maxKeyframes` 0 = no cap.
 */
export declare function policyLimits(policy: ValidatorPolicy): {
    maxText: number;
    maxCanvasString: number;
    maxAttr: number;
    maxOps: number;
    maxCanvasCmds: number;
    maxNodes: number;
    maxDepth: number;
    maxUseExpansion: number;
    maxColumns: number;
    maxCssRules: number;
    maxKeyframes: number;
    maxLiveAnims: number;
    maxCanvasPixels: number;
    maxImagePixels: number;
    maxImages: number;
    complexTextBudget: number;
    textBudget: number;
    stop: boolean;
};
/**
 * Style rules and `@keyframes` blocks in a sanitized stylesheet: a rule inside `@media` / `@supports` / `@container` /
 * `@layer` counts, the keyframe selectors inside `@keyframes` do not.
 */
export declare function countCssRules(css: string): {
    rules: number;
    keyframes: number;
};
export declare function validatorTables(policy?: ValidatorPolicy): unknown;
export declare class Validator {
    private nodes;
    private adopted;
    /** The adopted `<html>`, `<head>` and `<body>`: the renderer draws each from its creation, under the root or not. */
    private adoptedNodes;
    private dirtyStyles;
    private complexText;
    private totalText;
    private cssRules;
    /** A node went into a parent since the depth was last measured (checkTotals). */
    private inserted;
    /** The SVG `<use>` elements with a target, and whether the tree, an id or a target changed since they were counted. */
    private uses;
    private usesChanged;
    /** The elements with a `span`, and whether the tree or a span changed since their rows were counted. */
    private spanned;
    private spansChanged;
    private cssKeyframes;
    /** Each canvas's bitmap size (width, height), and their pixels together: the strict cap is on the sum. */
    private canvasSizes;
    private canvasPixels;
    private stopReason;
    private churnTokens;
    private churnAt;
    private clock;
    setClock(clock: () => number): void;
    /**
     * Until the host says the widget has loaded (`markLoaded`), inserted text is not charged to the churn bucket: building
     * the document in the loading tasks, in any number of batches, is bounded by the document's caps alone, so a load never
     * drops text they allow (a 48 K document of paragraphs lost them past ~45 K, silently, on every host).
     */
    private loading;
    /** The host's word that the loading tasks are over (their ops are in): from now on text changes are rate-limited. */
    markLoaded(): void;
    private takeChurn;
    private overChurn;
    /**
     * The data: images the widget has shown, each distinct URL once for its life (browsers keep decoded images past their
     * elements), and their pixels together. Kept under strict only: compat has no image caps.
     */
    private seenImages;
    private seenPixels;
    /** Counts the data: images a change let through, each new URL once. False when the widget stopped. */
    private seeImages;
    private policyName;
    private limits;
    get policy(): ValidatorPolicy;
    /**
     * Set once a counted cap was passed under strict: the reason the host stops the widget with (`die`), as it does for
     * memory or CPU. From then on every batch is refused whole, so the renderer keeps the last render that fit.
     */
    get stopped(): string | null;
    /** A cap passed: strict stops the widget (diagnostic `limit`, the host acts on it); compat only rejects the op. */
    private stop;
    private tooLongText;
    private tooLongAttr;
    /**
     * The deepest chain of nodes below the document root (`MAX_NESTING_DEPTH`): `<html>` is 1, `<body>` 2, a node nested N
     * deep is N. An explicit stack, not recursion, so a deep document never overflows the validator's own stack either.
     * Walks only the attached tree reachable from the root; a detached subtree in limbo is not laid out and does not count.
     */
    private deepestNode;
    /**
     * Where the drawn tree starts, with each start's depth: the root's children, and an adopted `<html>`, `<head>` or
     * `<body>` not under it yet (a script's batch can fill `<body>` before `<html>` is inserted, drawn all the same).
     */
    private drawnTops;
    /**
     * The nodes the browser clones for the `<use>` elements of the attached document: each clones its target's subtree,
     * and a `<use>` inside that subtree clones its own target too. Sizes are memoized per element, so a sprite or a chain
     * is counted in one pass. An id that several SVG elements hold clones the largest of them: the browser takes the first
     * in its tree order, which the model's can miss (the renderer never moves an adopted `<head>` or `<body>`). An unknown
     * id or one of no SVG element clones nothing. A reference cycle through any of them is Infinity: SVG 2 makes it an
     * error, Chrome draws nothing for it, and Firefox re-clones without end. Counting stops past `budget`. Explicit
     * stacks: a chain of references can be as long as the node cap.
     */
    private useExpansion;
    /** Keeps what the `<use>` count reads, as the renderer gets it: an element's `id`, an SVG `<use>`'s target. */
    private noteRef;
    /**
     * The document's counted totals (its text, CSS rules, `@keyframes`) after a whole batch, not op by op: a subtree
     * replaced in one task (`innerHTML`, `replaceChildren`) or two sheets rewritten in one task pass through a sum of the
     * old and the new that the document never holds. False when a total is over its cap (the widget stops).
     */
    private checkTotals;
    /**
     * The most columns a row group or a table takes, among those of an element with a span: a group's rows laid out as
     * the browser does (a cell starts past the columns earlier rows' `rowspan` still take), a table's columns and column
     * groups, a group without columns by its own span (local patch, NOTICE.md).
     */
    private widestRow;
    /**
     * Canvas `id` takes the bitmap `w` × `h` (an attribute, its removal, the shim's `r` command, a new canvas's 300 × 150);
     * false when the widget's canvases would hold more pixels together than strict allows (the widget stops).
     */
    private sizeCanvas;
    /** A canvas's `width` or `height` attribute set to `value` (null: removed), by HTML's rules for non-negative integers. */
    private sizeCanvasAttr;
    setPolicy(policy: ValidatorPolicy): void;
    private out;
    private diag;
    private env;
    constructor(diag: Diag, env?: CssEnv);
    get nodeCount(): number;
    /** The host theme changed: re-evaluate every stylesheet against it. */
    setTheme(colorScheme: CssEnv['colorScheme']): RenderOp[];
    private styleText;
    private get budgeted();
    /** The text an attribute value can put on screen under the strict budgets, or null if none. */
    private attrText;
    /** Media query strings from matchMedia(): prefers-color-scheme is answered from the host theme. */
    rewriteMediaQuery(query: string): string;
    /** Would a `canvas` op for `id` be accepted (a known `<canvas>` element)? Native hosts check this before validating canvas words themselves. */
    isCanvas(id: unknown): boolean;
    /**
     * A native host that keeps the node model itself (Swift `NativeValidator`) answers
     * "which rendered element is `id`" for the checks still done here (queries,
     * Web Animations): the tag, or null.
     */
    private nodeLookup;
    setNodeLookup(lookup: ((id: number) => string | null) | null): void;
    get cssEnv(): CssEnv;
    get diagnostics(): Diag;
    /** Validated canvas commands, with the same diagnostics as a `canvas` op. */
    canvasCommands(cmds: unknown): CanvasCmd[];
    /** Does `id` name an element the renderer knows about? (Used to validate queries.) */
    private renderedElement;
    processOps(batch: unknown): RenderOp[];
    private applyOp;
    private newNode;
    private opEl;
    private opCharData;
    private opData;
    private opInsert;
    private unlink;
    private opRemove;
    private opAttr;
    private opRemoveAttr;
    private canonAttrName;
    /**
     * The attribute gate. Returns the attribute(s) to set in the renderer:
     * usually one, none if the attribute is dropped.
     */
    private sanitizeAttr;
    private sanitizeUrlAttr;
    private opStyle;
    private opProp;
    private updateTextSlot;
    private releaseTextSlot;
    private opCall;
    private opCanvas;
    private tooManyCanvasCmds;
    /** A canvas argument: finite number, short string, boolean, null, flat number array, or object ref. */
    private canvasArg;
    private canvasArgs;
    /** A canvas call or property outside the profile: dropped with a `profile` diagnostic (once per name and canvas op). */
    private outOfProfile;
    private canvasCmd;
    /** Validate a sync query. Returns a clean copy, or null to answer with an error. */
    validateQuery(q: unknown): Query | null;
    private liveAnims;
    validateAnim(list: unknown): AnimRecord[];
    /** Event types the sandbox wants forwarded. */
    validateListen(types: unknown): string[];
    /** "Learned preventDefault" keys: `${nodeId}:${eventType}`. */
    validatePreventDefault(keys: unknown): string[];
}

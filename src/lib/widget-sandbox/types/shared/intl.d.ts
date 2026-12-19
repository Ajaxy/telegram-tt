export declare const MAX_COMPARE_STRING = 4096;
export declare const MAX_LOCALE_LIST = 128;
export declare const MAX_LOCALE_TAG = 157;
/** The RangeError message for a request past the limits above, or undefined. The shim throws it; the worker refuses */
export declare function intlLimitError(req: any): string | undefined;
export declare function formatIntl(req: any): string;

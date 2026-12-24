/** Use only on a trusted server. One client represents one website. */
export interface CloudyOptions {
    apiKey: string;
    websiteId: string;
    /** Per request, including reading the response. Defaults to 15 seconds. */
    timeoutMs?: number;
}
export type Mode = 'test' | 'live';
export type Purpose = 'marketing' | 'transactional';
export type KeyInfo = {
    website: string;
    mode: Mode;
    scope: 'auth:check';
};
export type Message = {
    from: string;
    to: string;
    subject: string;
    /** Stable business event ID. Reuse only for identical retries. */
    idempotencyKey: string;
} & ({
    text: string;
    html?: string;
} | {
    html: string;
    text?: string;
});
export type LiveMessage = Message & {
    fromName?: string;
};
export type Queued = {
    id: string;
    state: 'queued';
};
export type Simulation = {
    id: string;
    status: 'simulated';
    replayed: boolean;
    credits_used: 0;
};
export type Contact = {
    email: string;
    firstName?: string;
};
export type ContactImport = {
    listId: string;
    purpose: Purpose;
    contacts: readonly Contact[];
};
export type Membership = {
    listId: string;
    purpose: Purpose;
    emails: readonly string[];
    idempotencyKey: string;
};
export type ListInfo = {
    listId: string;
    name: string;
    purpose: Purpose;
};
export type ListPage = {
    lists: (ListInfo & {
        createdAt: string;
    })[];
    next: string | null;
};
export type ImportResult = {
    received: number;
    added: number;
    duplicates: number;
    suppressed?: number;
    validationPending?: boolean;
    creditsUsed: 0;
};
export type MembershipResult = {
    received: number;
    added: number;
    removed: number;
    skipped: number;
    validationPending: boolean;
    creditsUsed: 0;
};
export type ErrorCode = 'invalid_input' | 'wrong_mode' | 'timeout' | 'network' | 'api_error' | 'unexpected_response';
/** Does not retain request headers, message bodies or raw provider errors. */
export declare class CloudyError extends Error {
    readonly code: ErrorCode;
    readonly status?: number | undefined;
    constructor(code: ErrorCode, message: string, status?: number | undefined);
}
export declare class Cloudy {
    #private;
    constructor(options: CloudyOptions);
    readonly keys: {
        check: () => Promise<KeyInfo>;
    };
    readonly emails: {
        simulate: (m: Message) => Promise<Simulation>;
        /** Sends a real message with a production key. Queued does not mean delivered. */
        send: (m: LiveMessage) => Promise<Queued>;
    };
    readonly lists: {
        list: (filter?: {
            after?: string;
            purpose?: Purpose;
        }) => Promise<ListPage>;
        get: (listId: string) => Promise<ListInfo & {
            createdAt: string;
            count: number;
        }>;
        create: (data: {
            name: string;
            purpose: Purpose;
            idempotencyKey: string;
        }) => Promise<ListInfo & {
            creditsUsed: 0;
        }>;
    };
    readonly contacts: {
        import: (data: ContactImport) => Promise<ImportResult>;
        move: (data: Membership & {
            destinationListId: string;
        }) => Promise<MembershipResult>;
        remove: (data: Membership) => Promise<MembershipResult>;
    };
}

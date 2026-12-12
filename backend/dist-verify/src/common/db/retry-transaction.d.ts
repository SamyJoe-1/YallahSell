export declare function withDeadlockRetry<T>(fn: () => Promise<T>, label: string): Promise<T>;

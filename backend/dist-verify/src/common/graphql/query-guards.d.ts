import type { ASTVisitor, ValidationContext } from 'graphql';
export declare const MAX_QUERY_DEPTH = 15;
export declare const MAX_QUERY_NODES = 1500;
export declare function depthLimitRule(maxDepth?: number): (context: ValidationContext) => ASTVisitor;
export declare function nodeLimitRule(maxNodes?: number): (context: ValidationContext) => ASTVisitor;

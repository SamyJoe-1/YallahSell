export interface RoleRef {
    role: {
        key: string;
        scope: string;
    };
}
export declare function assertActorOutranksTarget(actorId: bigint | null, actorRoles: RoleRef[], targetRoles: RoleRef[]): void;

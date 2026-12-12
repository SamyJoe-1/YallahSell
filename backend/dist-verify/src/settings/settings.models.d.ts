export declare class AppSettingModel {
    id: string;
    key: string;
    value: string;
    description?: string;
    updatedById?: string;
    updatedAt: Date;
}
export declare class InHouseMerchantsModel {
    ids: string[];
}
export declare class ClientConfig {
    debugMode: boolean;
    diagnosticsMode: boolean;
    perfLogMode: boolean;
}

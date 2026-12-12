import type { AuthContextUser } from '../auth/auth.types';
import { GoogleOAuthService } from './google-oauth.service';
declare class GoogleAccountModel {
    id: string;
    email: string;
    lastUsedAt: string | null;
}
export declare class GoogleOAuthResolver {
    private readonly oauth;
    constructor(oauth: GoogleOAuthService);
    googleAccounts(me: AuthContextUser): Promise<GoogleAccountModel[]>;
    googleAuthorizeUrl(me: AuthContextUser, returnTo?: string): string;
    disconnectGoogleAccount(me: AuthContextUser, id: string): Promise<boolean>;
}
export {};

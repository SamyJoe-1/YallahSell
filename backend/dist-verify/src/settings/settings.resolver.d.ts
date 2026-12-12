import type { AuthContextUser } from '../auth/auth.types';
import { UpdateAppSettingInput } from './dto/settings.inputs';
import { SetInHouseMerchantsInput } from './dto/in-house-merchants.input';
import { AppSettingModel, ClientConfig, InHouseMerchantsModel } from './settings.models';
import { SettingsService } from './settings.service';
import { InHouseMerchantsService } from './in-house-merchants.service';
export declare class SettingsResolver {
    private readonly settings;
    private readonly inHouse;
    constructor(settings: SettingsService, inHouse: InHouseMerchantsService);
    clientConfig(): ClientConfig;
    appSettings(): Promise<AppSettingModel[]>;
    updateAppSetting(input: UpdateAppSettingInput, user: AuthContextUser): Promise<AppSettingModel>;
    inHouseMerchants(): Promise<InHouseMerchantsModel>;
    setInHouseMerchants(input: SetInHouseMerchantsInput, user: AuthContextUser): Promise<InHouseMerchantsModel>;
}

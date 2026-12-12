import { OnModuleInit } from '@nestjs/common';
import { CatalogSectionsService } from './catalog.sections.service';
export declare class CatalogModule implements OnModuleInit {
    private readonly sections;
    constructor(sections: CatalogSectionsService);
    onModuleInit(): Promise<void>;
}

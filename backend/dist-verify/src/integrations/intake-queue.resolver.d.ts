import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { IntakeQueueService } from './intake-queue.service';
import { IntakeQueueConsumer } from './intake-queue.consumer';
import { IntakeJobActionResultModel, IntakeJobDetailModel, IntakeJobIdsArgs, IntakeJobListArgs, IntakeJobPageModel } from './intake-queue.models';
export declare class IntakeQueueResolver {
    private readonly queue;
    private readonly consumer;
    private readonly authz;
    constructor(queue: IntakeQueueService, consumer: IntakeQueueConsumer, authz: AuthzService);
    intakeJobs(args: IntakeJobListArgs, me: AuthContextUser): Promise<IntakeJobPageModel>;
    intakeJob(id: string): Promise<IntakeJobDetailModel | null>;
    retryIntakeJobs({ ids }: IntakeJobIdsArgs): Promise<IntakeJobActionResultModel>;
    deleteIntakeJobs({ ids }: IntakeJobIdsArgs): Promise<IntakeJobActionResultModel>;
}

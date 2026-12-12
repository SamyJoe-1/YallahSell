"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationPrefsInput = exports.NotificationTablePageModel = exports.NotificationUnreadCountsModel = exports.NotificationPageArgs = exports.NotificationFeedArgs = exports.NotificationSettingsModel = exports.NotificationPageModel = exports.NotificationModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const admin_args_1 = require("../admin/admin.args");
const admin_models_1 = require("../admin/admin.models");
const notifications_types_1 = require("./notifications.types");
const SECTIONS = [
    'order',
    'product',
    'sku',
    'user',
    'banner',
    'collection',
    'security',
    'system',
    'invoice',
];
let NotificationModel = class NotificationModel {
    id;
    type;
    title;
    body;
    data;
    entityType;
    entityId;
    itemCount;
    actorLabel;
    createdAt;
    read;
};
exports.NotificationModel = NotificationModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], NotificationModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        description: '`section.thing_happened`. The prefix is the section the panel files it under.',
    }),
    __metadata("design:type", String)
], NotificationModel.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => String),
    __metadata("design:type", String)
], NotificationModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], NotificationModel.prototype, "body", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Deep-link parameters as a JSON string. A scalar, not a typed object: the shape differs per notification type and freezing it into the contract would make every new type a breaking change.',
    }),
    __metadata("design:type", Object)
], NotificationModel.prototype, "data", void 0);
__decorate([
    (0, graphql_1.Field)(() => String),
    __metadata("design:type", String)
], NotificationModel.prototype, "entityType", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], NotificationModel.prototype, "entityId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, {
        description: 'How many records this row stands for. >1 means it collapsed a bulk operation — an import of 900 orders is ONE notification saying 900, never 900 notifications.',
    }),
    __metadata("design:type", Number)
], NotificationModel.prototype, "itemCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], NotificationModel.prototype, "actorLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], NotificationModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean),
    __metadata("design:type", Boolean)
], NotificationModel.prototype, "read", void 0);
exports.NotificationModel = NotificationModel = __decorate([
    (0, graphql_1.ObjectType)('Notification')
], NotificationModel);
let NotificationPageModel = class NotificationPageModel {
    items;
    nextCursor;
};
exports.NotificationPageModel = NotificationPageModel;
__decorate([
    (0, graphql_1.Field)(() => [NotificationModel]),
    __metadata("design:type", Array)
], NotificationPageModel.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Opaque cursor for the next page. Null means the end. Cursor-based and not offset-based: the feed grows at the head, so page 2 by offset re-serves rows the user already read.',
    }),
    __metadata("design:type", Object)
], NotificationPageModel.prototype, "nextCursor", void 0);
exports.NotificationPageModel = NotificationPageModel = __decorate([
    (0, graphql_1.ObjectType)('NotificationPage')
], NotificationPageModel);
let NotificationSettingsModel = class NotificationSettingsModel {
    available;
    muted;
};
exports.NotificationSettingsModel = NotificationSettingsModel;
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], NotificationSettingsModel.prototype, "available", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], NotificationSettingsModel.prototype, "muted", void 0);
exports.NotificationSettingsModel = NotificationSettingsModel = __decorate([
    (0, graphql_1.ObjectType)('NotificationSettings')
], NotificationSettingsModel);
let NotificationFeedArgs = class NotificationFeedArgs {
    limit;
    cursor;
    sections;
};
exports.NotificationFeedArgs = NotificationFeedArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true, defaultValue: 20 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], NotificationFeedArgs.prototype, "limit", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], NotificationFeedArgs.prototype, "cursor", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(SECTIONS.length),
    (0, class_validator_1.IsIn)([...SECTIONS], { each: true }),
    __metadata("design:type", Array)
], NotificationFeedArgs.prototype, "sections", void 0);
exports.NotificationFeedArgs = NotificationFeedArgs = __decorate([
    (0, graphql_1.ArgsType)()
], NotificationFeedArgs);
let NotificationPageArgs = class NotificationPageArgs extends admin_args_1.AdminListArgs {
    section;
    read = 'all';
};
exports.NotificationPageArgs = NotificationPageArgs;
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Section prefix — `order`, `product`, …',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)([...SECTIONS]),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], NotificationPageArgs.prototype, "section", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        defaultValue: 'all',
        description: 'Read-state filter.',
    }),
    (0, class_validator_1.IsIn)(['all', 'unread', 'read']),
    __metadata("design:type", String)
], NotificationPageArgs.prototype, "read", void 0);
exports.NotificationPageArgs = NotificationPageArgs = __decorate([
    (0, graphql_1.ArgsType)()
], NotificationPageArgs);
let NotificationUnreadCountsModel = class NotificationUnreadCountsModel {
    all;
    order;
    product;
    system;
};
exports.NotificationUnreadCountsModel = NotificationUnreadCountsModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], NotificationUnreadCountsModel.prototype, "all", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], NotificationUnreadCountsModel.prototype, "order", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], NotificationUnreadCountsModel.prototype, "product", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], NotificationUnreadCountsModel.prototype, "system", void 0);
exports.NotificationUnreadCountsModel = NotificationUnreadCountsModel = __decorate([
    (0, graphql_1.ObjectType)('NotificationUnreadCounts')
], NotificationUnreadCountsModel);
let NotificationTablePageModel = class NotificationTablePageModel {
    rows;
    pageInfo;
    scanCapped;
};
exports.NotificationTablePageModel = NotificationTablePageModel;
__decorate([
    (0, graphql_1.Field)(() => [NotificationModel]),
    __metadata("design:type", Array)
], NotificationTablePageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], NotificationTablePageModel.prototype, "pageInfo", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean),
    __metadata("design:type", Boolean)
], NotificationTablePageModel.prototype, "scanCapped", void 0);
exports.NotificationTablePageModel = NotificationTablePageModel = __decorate([
    (0, graphql_1.ObjectType)('NotificationTablePage')
], NotificationTablePageModel);
let NotificationPrefsInput = class NotificationPrefsInput {
    muted;
};
exports.NotificationPrefsInput = NotificationPrefsInput;
__decorate([
    (0, graphql_1.Field)(() => [String], {
        description: 'Types to MUTE. A denylist, so a notification type shipped tomorrow reaches everybody instead of nobody who ever saved settings.',
    }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(notifications_types_1.ALL_TYPES.length),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], NotificationPrefsInput.prototype, "muted", void 0);
exports.NotificationPrefsInput = NotificationPrefsInput = __decorate([
    (0, graphql_1.InputType)()
], NotificationPrefsInput);
//# sourceMappingURL=notifications.models.js.map
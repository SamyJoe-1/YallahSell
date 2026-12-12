"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CurrentUser = void 0;
exports.requestMeta = requestMeta;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const client_ip_1 = require("../../common/net/client-ip");
exports.CurrentUser = (0, common_1.createParamDecorator)((_data, context) => {
    const req = graphql_1.GqlExecutionContext.create(context).getContext().req;
    return req.user;
});
function requestMeta(req) {
    const ip = (0, client_ip_1.clientIp)(req);
    const ua = req.headers['user-agent'];
    return {
        ip,
        userAgent: typeof ua === 'string' ? ua : undefined,
        country: (0, client_ip_1.clientCountry)(req),
    };
}
//# sourceMappingURL=current-user.decorator.js.map
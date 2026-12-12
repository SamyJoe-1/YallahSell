"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listenKey = exports.LISTEN_KEEP_SEC = exports.LISTEN_SEC = void 0;
exports.LISTEN_SEC = 60;
exports.LISTEN_KEEP_SEC = 90;
const listenKey = (id) => `int:listen:${id}`;
exports.listenKey = listenKey;
//# sourceMappingURL=integration-listen.js.map
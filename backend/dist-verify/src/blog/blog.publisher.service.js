"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var BlogPublisherService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BlogPublisherService = void 0;
const common_1 = require("@nestjs/common");
let BlogPublisherService = class BlogPublisherService {
    static { BlogPublisherService_1 = this; }
    logger = new common_1.Logger(BlogPublisherService_1.name);
    static DEBOUNCE_MS = 1500;
    pending = new Set();
    timer;
    warned = false;
    get url() {
        return (process.env.BLOG_REVALIDATE_URL ??
            'http://127.0.0.1:3004/blog/api/revalidate');
    }
    publish(tags) {
        const secret = process.env.BLOG_REVALIDATE_SECRET;
        if (!secret) {
            if (!this.warned) {
                this.warned = true;
                this.logger.warn('BLOG_REVALIDATE_SECRET unset — blog pages refresh on their ISR window only.');
            }
            return;
        }
        for (const t of tags)
            this.pending.add(t);
        if (this.timer)
            return;
        this.timer = setTimeout(() => {
            this.timer = undefined;
            const batch = [...this.pending];
            this.pending.clear();
            void fetch(this.url, {
                method: 'POST',
                headers: {
                    authorization: `Bearer ${secret}`,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ tags: batch }),
                signal: AbortSignal.timeout(5000),
            })
                .then((r) => {
                if (!r.ok)
                    this.logger.warn(`Blog revalidate HTTP ${r.status} for [${batch.join(', ')}]`);
            })
                .catch((e) => {
                this.logger.warn(`Blog revalidate failed: ${e.message}`);
            });
        }, BlogPublisherService_1.DEBOUNCE_MS);
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearTimeout(this.timer);
    }
};
exports.BlogPublisherService = BlogPublisherService;
exports.BlogPublisherService = BlogPublisherService = BlogPublisherService_1 = __decorate([
    (0, common_1.Injectable)()
], BlogPublisherService);
//# sourceMappingURL=blog.publisher.service.js.map
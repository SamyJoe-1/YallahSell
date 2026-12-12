"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.numericIds = numericIds;
exports.resolveDateWindow = resolveDateWindow;
exports.describeWindow = describeWindow;
exports.paginate = paginate;
exports.orderBy = orderBy;
const admin_args_1 = require("./admin.args");
function numericIds(ids) {
    if (!ids?.length)
        return undefined;
    const out = new Set();
    for (const raw of ids) {
        const n = Number(raw);
        if (Number.isInteger(n) && n > 0)
            out.add(n);
    }
    return out.size ? [...out] : undefined;
}
function resolveDateWindow(preset, from, to, now = new Date()) {
    const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    switch (preset) {
        case admin_args_1.DatePreset.all:
            return {};
        case admin_args_1.DatePreset.today:
            return { gte: startOfDay(now), lt: addDays(startOfDay(now), 1) };
        case admin_args_1.DatePreset.yesterday:
            return { gte: addDays(startOfDay(now), -1), lt: startOfDay(now) };
        case admin_args_1.DatePreset.this_week: {
            const dow = (now.getDay() + 6) % 7;
            const start = addDays(startOfDay(now), -dow);
            return { gte: start, lt: addDays(start, 7) };
        }
        case admin_args_1.DatePreset.this_month: {
            const start = new Date(now.getFullYear(), now.getMonth(), 1);
            return { gte: start, lt: new Date(now.getFullYear(), now.getMonth() + 1, 1) };
        }
        case admin_args_1.DatePreset.this_year:
            return {
                gte: new Date(now.getFullYear(), 0, 1),
                lt: new Date(now.getFullYear() + 1, 0, 1),
            };
        case admin_args_1.DatePreset.custom:
        case admin_args_1.DatePreset.custom_date: {
            const w = {};
            const parse = (s) => {
                const d = new Date(s.length > 10 ? s.replace(' ', 'T') : `${s}T00:00:00`);
                return Number.isNaN(d.getTime()) ? undefined : d;
            };
            if (from) {
                const d = parse(from);
                if (d)
                    w.gte = d;
            }
            if (to) {
                const d = parse(to);
                if (d) {
                    w.lt = to.length > 10 ? new Date(d.getTime() + 60_000) : addDays(d, 1);
                }
            }
            return w;
        }
    }
}
function describeWindow(w) {
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!w.gte && !w.lt)
        return 'All time';
    const last = w.lt ? new Date(w.lt.getTime() - 1) : undefined;
    if (w.gte && last)
        return `${fmt(w.gte)} → ${fmt(last)}`;
    if (w.gte)
        return `${fmt(w.gte)} → …`;
    return `… → ${fmt(last)}`;
}
function paginate(args, total) {
    const perPage = args.perPage;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const requested = Math.min(Math.max(1, args.page), admin_args_1.MAX_PAGE);
    const clamped = requested > totalPages;
    const page = clamped ? 1 : requested;
    const skip = (page - 1) * perPage;
    return {
        skip,
        take: perPage,
        info: {
            page,
            perPage,
            total,
            totalPages,
            from: total === 0 ? 0 : skip + 1,
            to: Math.min(skip + perPage, total),
            clamped,
        },
    };
}
function orderBy(map, key, dir, fallback) {
    const build = (key && map[key]) || map[fallback];
    return build(dir);
}
//# sourceMappingURL=admin.util.js.map
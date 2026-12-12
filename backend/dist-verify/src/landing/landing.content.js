"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_THEME = exports.LANDING_ICONS = void 0;
exports.isLandingIcon = isLandingIcon;
exports.defaultFlags = defaultFlags;
exports.defaultTrust = defaultTrust;
exports.defaultPayments = defaultPayments;
exports.defaultDetails = defaultDetails;
exports.markFrom = markFrom;
const admin_product_service_1 = require("../admin/admin.product.service");
exports.LANDING_ICONS = [
    'truck',
    'return',
    'cash',
    'shield',
    'bolt',
    'leaf',
    'list',
    'bag',
    'star',
    'help',
];
function isLandingIcon(v) {
    return exports.LANDING_ICONS.includes(v);
}
exports.DEFAULT_THEME = {
    brand: '#00697f',
    brandDeep: '#004e5f',
    brandTint: '#e2f0f4',
    cta: '#e05e00',
    ctaHover: '#f57209',
    brandDark: '#54c4dd',
    brandDeepDark: '#8adcef',
    brandTintDark: '#0f2f38',
    ctaDark: '#f5760d',
    ctaHoverDark: '#ff8d2e',
};
function defaultFlags(template) {
    const base = {
        rail: true,
        trust: true,
        urgency: false,
        reviews: false,
        details: true,
        stickyBar: true,
        tapToForm: true,
        formFirst: false,
    };
    if (template === 'flyer') {
        return { ...base, rail: false, stickyBar: false, tapToForm: true };
    }
    if (template === 'editorial') {
        return { ...base, urgency: false, stickyBar: true, tapToForm: false };
    }
    return base;
}
const COPY = {
    ar: {
        cod: 'الدفع عند الاستلام',
        codSub: 'تدفع نقداً عند وصول الطلب',
        freeShip: 'شحن مجاني',
        paidShip: 'الشحن يُحسب عند الطلب',
        deliveryIn: (d) => `التوصيل خلال ${d} أيام`,
        dispatchIn: (d) => `الشحن خلال ${d} أيام`,
        replace: 'استبدال عند وجود عيب',
        replaceSub: 'نتواصل معك قبل الشحن للتأكيد',
        detailsTitle: 'تفاصيل المنتج',
        specsTitle: 'المواصفات',
    },
    en: {
        cod: 'Cash on delivery',
        codSub: 'Pay in cash when your order arrives',
        freeShip: 'Free shipping',
        paidShip: 'Shipping calculated on order',
        deliveryIn: (d) => `Delivered in ${d} days`,
        dispatchIn: (d) => `Dispatched in ${d} days`,
        replace: 'Replaced if faulty',
        replaceSub: 'We call to confirm before we ship',
        detailsTitle: 'Product details',
        specsTitle: 'Specifications',
    },
};
function defaultTrust(locale, lane, freeShipping) {
    const t = COPY[locale];
    const out = [
        { icon: 'cash', title: t.cod, sub: t.codSub },
    ];
    if (lane.deliveryDays) {
        out.push({
            icon: 'truck',
            title: t.deliveryIn(lane.deliveryDays),
            sub: freeShipping ? t.freeShip : t.paidShip,
        });
    }
    else if (freeShipping) {
        out.push({ icon: 'truck', title: t.freeShip, sub: t.codSub });
    }
    if (lane.dispatchDays) {
        out.push({ icon: 'bolt', title: t.dispatchIn(lane.dispatchDays), sub: '' });
    }
    out.push({ icon: 'shield', title: t.replace, sub: t.replaceSub });
    return out.slice(0, 4);
}
function defaultPayments(locale) {
    const t = COPY[locale];
    return [{ value: 'cod', title: t.cod, sub: t.codSub, tag: null }];
}
function defaultDetails(locale, description, specs) {
    const t = COPY[locale];
    const out = [];
    const prose = (0, admin_product_service_1.sanitizeDescription)((description ?? '').trim());
    if (prose) {
        out.push({ icon: 'list', title: t.detailsTitle, html: prose });
    }
    if (specs.length) {
        const rows = specs
            .slice(0, 30)
            .map((s) => `<li><strong>${escapeHtml(s.key)}</strong>: ${escapeHtml(s.value)}</li>`)
            .join('');
        out.push({ icon: 'bag', title: t.specsTitle, html: `<ul>${rows}</ul>` });
    }
    return out;
}
function escapeHtml(s) {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
function markFrom(name) {
    const chars = Array.from(name.trim());
    return chars.length ? chars[0] : '•';
}
//# sourceMappingURL=landing.content.js.map
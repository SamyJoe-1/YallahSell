"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ENTITY_KEYS = exports.CASCADE_PLANS = void 0;
exports.isEntityKey = isEntityKey;
const COUNTRY = {
    table: 'countries',
    db: 'catalog',
    label: 'Country',
    labelColumn: 'name_en',
    steps: [
        {
            table: 'country_fees',
            label: 'Fee configuration',
            db: 'catalog',
            where: 'country_id = :root',
        },
        {
            table: 'shipping_lanes',
            label: 'Shipping lanes',
            db: 'catalog',
            where: '(from_country_id = :root OR to_country_id = :root)',
        },
        {
            table: 'product_country_offers',
            label: 'Country offers',
            db: 'catalog',
            where: 'country_id = :root',
        },
        {
            table: 'product_skus',
            label: 'SKUs',
            db: 'catalog',
            where: 'country_id = :root',
        },
        {
            table: 'cities',
            label: 'Cities',
            db: 'catalog',
            where: 'country_id = :root',
        },
        {
            table: 'areas',
            label: 'Areas',
            db: 'catalog',
            where: 'city_id IN (SELECT id FROM cities WHERE country_id = :root)',
        },
        {
            table: 'service_requests',
            label: 'Service requests',
            db: 'catalog',
            where: 'country_id = :root',
        },
        {
            table: 'products',
            label: 'Products left with no market',
            db: 'catalog',
            where: 'NOT EXISTS (SELECT 1 FROM product_country_offers o ' +
                'WHERE o.product_id = products.id AND o.deleted_at IS NULL) ' +
                'AND EXISTS (SELECT 1 FROM product_country_offers o2 ' +
                'WHERE o2.product_id = products.id AND o2.deleted_batch = :batch)',
            requiresBatch: true,
        },
    ],
};
const CITY = {
    table: 'cities',
    db: 'catalog',
    label: 'City',
    labelColumn: 'name_en',
    steps: [{ table: 'areas', label: 'Areas', db: 'catalog', where: 'city_id = :root' }],
};
const AREA = {
    table: 'areas',
    db: 'catalog',
    label: 'Area',
    labelColumn: 'name_en',
    steps: [],
};
const CATEGORY = {
    table: 'categories',
    db: 'catalog',
    label: 'Category',
    labelColumn: 'name_en',
    steps: [
        { table: 'products', label: 'Products', db: 'catalog', where: 'category_id = :root' },
        {
            table: 'product_country_offers',
            label: 'Country offers',
            db: 'catalog',
            where: 'product_id IN (SELECT id FROM products WHERE category_id = :root)',
        },
        {
            table: 'product_skus',
            label: 'SKUs',
            db: 'catalog',
            where: 'product_id IN (SELECT id FROM products WHERE category_id = :root)',
        },
    ],
};
const PRODUCT = {
    table: 'products',
    db: 'catalog',
    label: 'Product',
    labelColumn: 'title_en',
    steps: [
        {
            table: 'product_country_offers',
            label: 'Country offers',
            db: 'catalog',
            where: 'product_id = :root',
        },
        { table: 'product_skus', label: 'SKUs', db: 'catalog', where: 'product_id = :root' },
        {
            table: 'service_requests',
            label: 'Service requests',
            db: 'catalog',
            where: 'product_id = :root',
        },
    ],
};
const OFFER = {
    table: 'product_country_offers',
    db: 'catalog',
    label: 'Country offer',
    labelColumn: 'id',
    steps: [
        {
            table: 'product_skus',
            label: 'SKUs',
            db: 'catalog',
            where: '(product_id, country_id) IN (SELECT product_id, country_id ' +
                'FROM product_country_offers WHERE id = :root)',
        },
    ],
};
const SKU = {
    table: 'product_skus',
    db: 'catalog',
    label: 'SKU',
    labelColumn: '(SELECT l.code FROM sku_list l WHERE l.id = product_skus.sku_list_id)',
    steps: [],
};
const LANE = {
    table: 'shipping_lanes',
    db: 'catalog',
    label: 'Shipping lane',
    labelColumn: 'id',
    steps: [],
};
const COLLECTION = {
    table: 'collections',
    db: 'catalog',
    label: 'Collection',
    labelColumn: 'name_en',
    steps: [],
};
const BANNER = {
    table: 'banners',
    db: 'catalog',
    label: 'Banner',
    labelColumn: 'alt_en',
    steps: [],
};
const SERVICE_REQUEST = {
    table: 'service_requests',
    db: 'catalog',
    label: 'Service request',
    labelColumn: 'name',
    steps: [],
};
const INTEGRATION = {
    table: 'integrations',
    db: 'catalog',
    label: 'Integration',
    labelColumn: 'label',
    steps: [],
};
const LANDING_PAGE = {
    table: 'landing_pages',
    db: 'catalog',
    label: 'Landing page',
    labelColumn: 'title',
    steps: [],
};
const ROLE = {
    table: 'roles',
    db: 'auth',
    label: 'Role',
    labelColumn: 'name',
    blockWhen: 'is_system = 1',
    blockReason: 'System roles cannot be archived — the platform depends on them existing.',
    steps: [],
};
const PERMISSION = {
    table: 'permissions',
    db: 'auth',
    label: 'Permission',
    labelColumn: '`key`',
    steps: [],
};
const USER = {
    table: 'users',
    db: 'auth',
    label: 'User',
    labelColumn: 'email',
    steps: [
        {
            table: 'products',
            label: 'Seller-owned products',
            db: 'catalog',
            where: 'owner_seller_id = :root',
        },
        {
            table: 'product_skus',
            label: 'Seller stock',
            db: 'catalog',
            where: 'owner_seller_id = :root',
        },
    ],
};
const ORDER = {
    table: 'orders',
    db: 'catalog',
    label: 'Order',
    labelColumn: 'id',
    blockWhen: 'finance_settled_at IS NOT NULL',
    blockReason: 'This order is financially settled — archiving it would hide a paid order from the wallet ledger. Reset or cancel it first.',
    steps: [],
};
exports.CASCADE_PLANS = {
    order: ORDER,
    country: COUNTRY,
    city: CITY,
    area: AREA,
    category: CATEGORY,
    product: PRODUCT,
    offer: OFFER,
    sku: SKU,
    lane: LANE,
    collection: COLLECTION,
    banner: BANNER,
    serviceRequest: SERVICE_REQUEST,
    integration: INTEGRATION,
    landingPage: LANDING_PAGE,
    role: ROLE,
    permission: PERMISSION,
    user: USER,
};
exports.ENTITY_KEYS = Object.keys(exports.CASCADE_PLANS);
function isEntityKey(v) {
    return Object.prototype.hasOwnProperty.call(exports.CASCADE_PLANS, v);
}
//# sourceMappingURL=cascade-plan.js.map
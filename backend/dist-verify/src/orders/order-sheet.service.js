"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var OrderSheetService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderSheetService = void 0;
const common_1 = require("@nestjs/common");
const app_exception_1 = require("../common/errors/app.exception");
const order_import_constants_1 = require("./order-import.constants");
let OrderSheetService = class OrderSheetService {
    static { OrderSheetService_1 = this; }
    logger = new common_1.Logger(OrderSheetService_1.name);
    serviceUrl = process.env.EXPORT_SERVICE_URL ?? 'http://localhost:4010';
    static PARSE_TIMEOUT_MS = 120_000;
    static ENCODE_TIMEOUT_MS = 60_000;
    async parse(bytes, format) {
        if (bytes.length === 0) {
            throw app_exception_1.AppException.validation('That file is empty.');
        }
        const sheet = await this.call(`/parse?format=${format}`, bytes, 'application/octet-stream', OrderSheetService_1.PARSE_TIMEOUT_MS, 'json');
        if (!sheet.headers.length) {
            throw app_exception_1.AppException.validation('The first row of that file has no column headings.');
        }
        if (!sheet.rows.length) {
            throw app_exception_1.AppException.validation('That file has headings but no data rows underneath them.');
        }
        if (sheet.truncated || sheet.totalRows > order_import_constants_1.IMPORT_MAX_ROWS) {
            throw app_exception_1.AppException.validation(`That file has more than ${order_import_constants_1.IMPORT_MAX_ROWS.toLocaleString()} rows. Split it and import the parts.`);
        }
        return sheet;
    }
    async template() {
        const columns = order_import_constants_1.SHEET_FIELDS.map((f) => ({
            key: f.key,
            label: f.required ? `${f.label} *` : f.label,
            type: f.type === 'money' ? 'number' : f.type,
            width: f.key === 'address' ? 34 : f.key === 'note' ? 28 : 18,
        }));
        const rows = [
            {
                product: 'SKU-1001',
                name: 'Ahmed Al Otaibi',
                mobile: '0501234567',
                address: 'Flat 3, Al Olaya Street, near the pharmacy',
                quantity: '2',
                codAmount: '349.00',
                reference: 'ORD-1042',
                city: 'Riyadh',
                area: 'Al Olaya',
                note: 'Call before 6pm',
                lat: '24.71355',
                lng: '46.67529',
                nationalAddress: 'RQAA2929',
            },
            {
                product: 'SKU-2004',
                name: 'Ahmed Al Otaibi',
                mobile: '0501234567',
                address: 'Flat 3, Al Olaya Street, near the pharmacy',
                quantity: '1',
                codAmount: '349.00',
                reference: 'ORD-1042',
                city: 'Riyadh',
                area: 'Al Olaya',
                note: 'Call before 6pm',
                lat: '24.71355',
                lng: '46.67529',
                nationalAddress: 'RQAA2929',
            },
            {
                product: 'SKU-1001',
                name: 'Sara Hassan',
                mobile: '+966 55 987 6543',
                address: 'Villa 12, Al Nakheel District',
                quantity: '1',
                codAmount: '199.50',
                reference: '',
                city: 'Jeddah',
                area: '',
                note: '',
                lat: '',
                lng: '',
                nationalAddress: '',
            },
            {
                product: 'SKU-3310',
                name: 'Mohammed Nasser',
                mobile: '00966533112244',
                address: 'Building 8, King Fahd Road',
                quantity: '3',
                codAmount: '780.00',
                reference: '',
                city: 'Dammam',
                area: 'Al Faisaliyah',
                note: 'Leave with the guard',
                lat: '',
                lng: '',
                nationalAddress: '',
            },
            {
                product: 'SKU-4021',
                name: 'Noura Al Qahtani',
                mobile: '966501112233',
                address: 'Apartment 21, Al Rawdah',
                quantity: '1',
                codAmount: '129.00',
                reference: '',
                city: '',
                area: '',
                note: '',
                lat: '',
                lng: '',
                nationalAddress: '',
            },
        ];
        const buf = await this.encode('yallahsell-orders-template.xlsx', 'Orders', columns, rows, { totals: false });
        return { buf, filename: 'yallahsell-orders-template.xlsx' };
    }
    async report(rows) {
        const stamp = new Date().toISOString().slice(0, 10);
        const filename = `order-import-report-${stamp}.xlsx`;
        const buf = await this.encode(filename, 'Import report', [
            { key: 'row', label: 'Sheet row', type: 'number', width: 12 },
            { key: 'status', label: 'Status', type: 'text', width: 12 },
            { key: 'orderId', label: 'Order ID', type: 'text', width: 14 },
            { key: 'clientName', label: 'Client', type: 'text', width: 24 },
            { key: 'phone', label: 'Phone', type: 'text', width: 18 },
            { key: 'products', label: 'Products', type: 'text', width: 26 },
            { key: 'reason', label: 'Reason', type: 'text', width: 20 },
            { key: 'detail', label: 'What to fix', type: 'text', width: 52 },
        ], rows);
        return { buf, filename };
    }
    encode(filename, sheetName, columns, rows, opts = {}) {
        return this.call('/export', Buffer.from(JSON.stringify({
            filename,
            sheetName,
            columns,
            rows,
            totals: opts.totals ?? true,
        })), 'application/json', OrderSheetService_1.ENCODE_TIMEOUT_MS, 'binary');
    }
    async call(path, body, contentType, timeoutMs, expect) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const res = await fetch(`${this.serviceUrl}${path}`, {
                method: 'POST',
                headers: { 'Content-Type': contentType },
                body: new Uint8Array(body),
                signal: controller.signal,
            });
            if (!res.ok) {
                if (res.status === 400) {
                    const detail = (await res.json().catch(() => null));
                    throw app_exception_1.AppException.validation(detail?.error ?? 'That file could not be read as a spreadsheet.');
                }
                this.logger.error(`exporter ${path} responded ${res.status}`);
                throw app_exception_1.AppException.validation('The spreadsheet service is unavailable. Try again in a moment.');
            }
            return (expect === 'json'
                ? await res.json()
                : Buffer.from(await res.arrayBuffer()));
        }
        catch (e) {
            if (e instanceof app_exception_1.AppException)
                throw e;
            this.logger.error(`exporter ${path} failed: ${e instanceof Error ? e.message : String(e)}`);
            throw app_exception_1.AppException.validation('The spreadsheet service did not respond. Try again in a moment.');
        }
        finally {
            clearTimeout(timer);
        }
    }
};
exports.OrderSheetService = OrderSheetService;
exports.OrderSheetService = OrderSheetService = OrderSheetService_1 = __decorate([
    (0, common_1.Injectable)()
], OrderSheetService);
//# sourceMappingURL=order-sheet.service.js.map
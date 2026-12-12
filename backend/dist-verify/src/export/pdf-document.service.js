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
var PdfDocumentService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PdfDocumentService = void 0;
const common_1 = require("@nestjs/common");
const PdfPrinter = require('pdfmake');
const vfsRaw = require('pdfmake/build/vfs_fonts.js');
const VFS = (vfsRaw.pdfMake?.vfs ??
    vfsRaw.vfs ??
    vfsRaw);
let PdfDocumentService = PdfDocumentService_1 = class PdfDocumentService {
    logger = new common_1.Logger(PdfDocumentService_1.name);
    printer;
    constructor() {
        const face = (name) => Buffer.from(VFS[name], 'base64');
        this.printer = new PdfPrinter({
            Roboto: {
                normal: face('Roboto-Regular.ttf'),
                bold: face('Roboto-Medium.ttf'),
                italics: face('Roboto-Italic.ttf'),
                bolditalics: face('Roboto-MediumItalic.ttf'),
            },
        });
    }
    async render(opts) {
        const content = [
            { text: opts.title, style: 'title' },
            {
                text: opts.meta.join('\n'),
                style: 'meta',
                margin: [0, 2, 0, 10],
            },
        ];
        if (opts.summary && opts.summary.length > 0) {
            content.push({
                table: {
                    widths: ['*', 'auto'],
                    body: opts.summary.map((l) => [
                        { text: l.label, bold: l.strong, color: '#333333' },
                        {
                            text: l.value,
                            bold: l.strong,
                            alignment: 'right',
                            fontSize: l.strong ? 9 : 7.5,
                        },
                    ]),
                },
                layout: {
                    hLineWidth: (i, node) => i === 0 || i === node.table.body.length ? 0.75 : 0.25,
                    vLineWidth: (i) => (i === 0 || i === 2 ? 0.75 : 0),
                    hLineColor: () => '#999999',
                    vLineColor: () => '#999999',
                    paddingLeft: () => 6,
                    paddingRight: () => 6,
                    paddingTop: () => 3,
                    paddingBottom: () => 3,
                },
                margin: [0, 0, 0, opts.summaryNote ? 3 : 10],
            });
            if (opts.summaryNote) {
                content.push({
                    text: opts.summaryNote,
                    style: 'note',
                    margin: [0, 0, 0, 10],
                });
            }
        }
        for (const section of opts.sections) {
            content.push({
                text: section.heading,
                style: 'heading',
                pageBreak: section.pageBreakBefore ? 'before' : undefined,
            });
            if (section.note)
                content.push({ text: section.note, style: 'note' });
            content.push(this.table(section));
        }
        const docDefinition = {
            content,
            pageSize: 'A4',
            pageOrientation: opts.landscape ? 'landscape' : 'portrait',
            pageMargins: [28, 32, 28, 36],
            defaultStyle: { font: 'Roboto', fontSize: 7.5, lineHeight: 1.1 },
            styles: {
                title: { fontSize: 14, bold: true, margin: [0, 0, 0, 2] },
                meta: { fontSize: 7, color: '#555555' },
                heading: {
                    fontSize: 9,
                    bold: true,
                    margin: [0, 10, 0, 3],
                },
                note: { fontSize: 6.5, color: '#666666', margin: [0, 0, 0, 3] },
                th: { bold: true, fontSize: 7, color: '#222222' },
            },
            header: (currentPage) => opts.runningHeader && currentPage > 1
                ? {
                    text: opts.runningHeader,
                    fontSize: 6.5,
                    color: '#777777',
                    margin: [28, 14, 28, 0],
                }
                : null,
            footer: (currentPage, pageCount) => ({
                text: `${currentPage} / ${pageCount}`,
                alignment: 'center',
                fontSize: 6.5,
                color: '#888888',
                margin: [0, 8, 0, 0],
            }),
        };
        const stream = this.printer.createPdfKitDocument(docDefinition);
        const chunks = [];
        return new Promise((resolve, reject) => {
            stream.on('data', (c) => chunks.push(c));
            stream.on('end', () => resolve(Buffer.concat(chunks)));
            stream.on('error', reject);
            stream.end();
        });
    }
    table(section) {
        const widths = section.columns.map((c) => c.width ?? 'auto');
        const header = section.columns.map((c) => ({
            text: c.header,
            style: 'th',
            alignment: c.align ?? 'left',
        }));
        const body = [
            header,
            ...(section.rows.length > 0
                ? section.rows.map((row) => row.map((cell, i) => ({
                    text: cell === null || cell === undefined ? '' : String(cell),
                    alignment: section.columns[i]?.align ?? 'left',
                    noWrap: false,
                })))
                : [
                    [
                        {
                            text: 'No rows in this window.',
                            colSpan: section.columns.length,
                            italics: true,
                            color: '#888888',
                        },
                        ...Array(Math.max(0, section.columns.length - 1)).fill({}),
                    ],
                ]),
        ];
        if (section.footerRow && section.rows.length > 0) {
            body.push(section.footerRow.map((cell, i) => ({
                text: cell === null || cell === undefined ? '' : String(cell),
                alignment: section.columns[i]?.align ?? 'left',
                bold: true,
                noWrap: false,
            })));
        }
        const last = body.length;
        return {
            table: { headerRows: 1, dontBreakRows: true, widths, body },
            layout: {
                fillColor: (i) => i === 0 && (section.zebra || section.footerRow)
                    ? '#f1f1f1'
                    : section.footerRow && i === last - 1
                        ? '#f1f1f1'
                        : section.zebra && i % 2 === 0
                            ? '#fafafa'
                            : null,
                hLineWidth: (i) => i === 1 || (section.footerRow && i === last - 1) ? 0.75 : 0.25,
                vLineWidth: () => 0.25,
                hLineColor: () => '#bbbbbb',
                vLineColor: () => '#dddddd',
                paddingLeft: () => 3,
                paddingRight: () => 3,
                paddingTop: () => 1.5,
                paddingBottom: () => 1.5,
            },
            margin: [0, 0, 0, 6],
        };
    }
};
exports.PdfDocumentService = PdfDocumentService;
exports.PdfDocumentService = PdfDocumentService = PdfDocumentService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [])
], PdfDocumentService);
//# sourceMappingURL=pdf-document.service.js.map
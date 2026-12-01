import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const commonSource = readFileSync(
    new URL("../www/common.js", import.meta.url),
    "utf8"
);
const supabaseSource = readFileSync(
    new URL("../www/supabase.js", import.meta.url),
    "utf8"
);

function createValidationContext({ site = "Project", date = "02/12/2026" } = {}) {
    const notifications = [];
    const elements = {
        Site: {
            value: site,
            focusCount: 0,
            focus() {
                this.focusCount += 1;
            },
            scrollIntoView() {}
        },
        date: {
            value: date,
            focusCount: 0,
            focus() {
                this.focusCount += 1;
            },
            scrollIntoView() {}
        }
    };
    const missingBrandRow = {
        classList: {
            values: new Set(),
            add(value) {
                this.values.add(value);
            },
            remove(value) {
                this.values.delete(value);
            }
        },
        scrollCount: 0,
        focusCount: 0,
        scrollIntoView() {
            this.scrollCount += 1;
        },
        focus() {
            this.focusCount += 1;
        }
    };
    const document = {
        addEventListener() {},
        body: {
            appendChild(toast) {
                notifications.push(toast.innerText);
            },
            removeChild() {}
        },
        createElement() {
            return {
                classList: { add() {}, remove() {} },
                innerText: ""
            };
        },
        getElementById(id) {
            if (!elements[id]) {
                elements[id] = {
                    value: "",
                    style: {},
                    addEventListener() {}
                };
            }
            return elements[id];
        },
        querySelectorAll() {
            return [];
        },
        querySelector(selector) {
            return selector;
        }
    };
    document.querySelector = (selector) => {
        missingBrandRow.selector = selector;
        return missingBrandRow;
    };

    const window = {
        location: { pathname: "/index.html" },
        addEventListener() {}
    };
    const context = vm.createContext({
        document,
        window,
        localStorage: {
            getItem() {
                return "[]";
            }
        },
        setTimeout() {},
        console
    });

    vm.runInContext(commonSource, context);
    return {
        context,
        validate: window.validatePdfRequirements,
        elements,
        notifications,
        missingBrandRow
    };
}

test("rejects a blank or whitespace-only site name and focuses the field", () => {
    const { validate, elements, notifications } = createValidationContext({
        site: " \t ",
        date: "02/12/2026"
    });

    assert.equal(validate([{ brand: "Finolex" }]), false);
    assert.deepEqual(notifications, ["Please enter the Site Name."]);
    assert.equal(elements.Site.focusCount, 1);
});

test("rejects a missing date and focuses the date field", () => {
    const { validate, elements, notifications } = createValidationContext({
        site: "Project",
        date: ""
    });

    assert.equal(validate([{ brand: "Finolex" }]), false);
    assert.deepEqual(notifications, ["Please select the Date."]);
    assert.equal(elements.date.focusCount, 1);
});

test("rejects an item without a brand and highlights its cart row", () => {
    const { validate, notifications, missingBrandRow } = createValidationContext();

    assert.equal(validate([{ brand: "Astral" }, { brand: " " }]), false);
    assert.deepEqual(notifications, [
        "Please select a Brand for all selected items."
    ]);
    assert.equal(missingBrandRow.selector, '[data-cart-item-index="1"]');
    assert.equal(missingBrandRow.classList.values.has("missing-brand-row"), true);
    assert.equal(missingBrandRow.focusCount, 1);
    assert.equal(missingBrandRow.scrollCount, 1);
});

test("accepts a completed site, date, and brand for every selected item", () => {
    const { validate, notifications } = createValidationContext();

    assert.equal(validate([{ brand: "Finolex" }, { brand: "Supreme" }]), true);
    assert.deepEqual(notifications, []);
});

test("accepts Extra Items without a brand while requiring brands for other categories", () => {
    const { validate } = createValidationContext();

    assert.equal(validate([{ category: "Extra Items", brand: "" }]), true);
    assert.equal(validate([{ category: "PVC Fittings", brand: "" }]), false);
});

test("parses and formats DD/MM/YYYY dates without accepting impossible dates", () => {
    const { context } = createValidationContext();

    assert.equal(context.parseDisplayDate("09/02/2026"), "2026-02-09");
    assert.equal(context.formatDisplayDate("2026-02-09"), "09/02/2026");
    assert.equal(context.parseDisplayDate("29/02/2024"), "2024-02-29");
    assert.equal(context.parseDisplayDate("29/02/2025"), null);
    assert.equal(context.parseDisplayDate("31/04/2026"), null);
    assert.equal(context.parseDisplayDate("02/31/2026"), null);
});

test("date control uses a locale-independent text entry with DD/MM/YYYY guidance", () => {
    const indexHtml = readFileSync(new URL("../www/index.html", import.meta.url), "utf8");

    assert.match(indexHtml, /type="text"[\s\S]*?id="date"[\s\S]*?placeholder="DD\/MM\/YYYY"/);
    assert.match(indexHtml, /id="dateFormatHint">Enter date as DD\/MM\/YYYY\./);
    assert.match(indexHtml, /type="date"[\s\S]*?id="datePicker"/);
    assert.match(indexHtml, /onclick="openDatePicker\(\)"/);
});

test("stops PDF creation and upload when required fields are missing", async () => {
    const { context, elements, notifications } = createValidationContext({
        site: " \t ",
        date: "2026-12-02"
    });
    let sessionChecks = 0;
    let pdfCreations = 0;
    let uploads = 0;

    context.filterPDFHistory = () => {};
    context.localStorage.getItem = () => JSON.stringify([
        { name: "Test item", qty: 1, brand: "Finolex" }
    ]);
    context.window.supabase = {
        createClient() {
            return {
                auth: {
                    async getSession() {
                        sessionChecks += 1;
                        return { data: { session: null }, error: null };
                    }
                },
                storage: {
                    from() {
                        return {
                            async upload() {
                                uploads += 1;
                            }
                        };
                    }
                }
            };
        }
    };
    context.window.jspdf = {
        jsPDF: class {
            constructor() {
                pdfCreations += 1;
            }
        }
    };
    vm.runInContext(supabaseSource, context);

    await context.window.downloadCombinedPDF();

    assert.deepEqual(notifications, ["Please enter the Site Name."]);
    assert.equal(elements.Site.focusCount, 1);
    assert.equal(sessionChecks, 1);
    assert.equal(pdfCreations, 0);
    assert.equal(uploads, 0);
});

test("generates and uploads an Extra Items PDF without a brand and displays DD/MM/YYYY", async () => {
    const { context } = createValidationContext({
        site: "Family House",
        date: "09/02/2026"
    });
    const item = {
        name: "PVC PASTE 1/4 LITRE",
        qty: 2,
        brand: "",
        category: "Extra Items"
    };
    const captured = { table: null, text: [], uploaded: null, filename: null };
    const pdfButton = {
        disabled: false,
        textContent: ""
    };

    context.window.parseDisplayDate = context.parseDisplayDate;
    context.window.formatDisplayDate = context.formatDisplayDate;
    context.localStorage.getItem = () => JSON.stringify([item]);
    context.window.supabase = {
        createClient() {
            return {
                auth: {
                    async getSession() {
                        return { data: { session: { user: { id: "family-user" } } }, error: null };
                    }
                },
                storage: {
                    from() {
                        return {
                            async upload() {
                                return { error: null };
                            }
                        };
                    }
                },
                from() {
                    return {
                        async insert(values) {
                            captured.uploaded = values;
                            return { error: null };
                        },
                        select() {
                            return {
                                is() {
                                    return this;
                                },
                                async order() {
                                    return { data: [], error: null };
                                }
                            };
                        }
                    };
                }
            };
        }
    };
    context.window.jspdf = {
        jsPDF: class {
            constructor() {
                this.lastAutoTable = { finalY: 60 };
            }
            setFont() {}
            setFontSize() {}
            text(value) {
                captured.text.push(value);
            }
            autoTable(options) {
                captured.table = options;
            }
            output() {
                return { size: 3, type: "application/pdf" };
            }
            save(filename) {
                captured.filename = filename;
            }
        }
    };
    context.document.getElementById = (id) => {
        if (id === "generatePDFButton") return pdfButton;
        if (id === "date") return { value: "09/02/2026" };
        if (id === "Site") return { value: "Family House" };
        if (id === "pdfHistoryList") {
            return { innerHTML: "", addEventListener() {} };
        }
        return {
            value: "",
            style: {},
            addEventListener() {}
        };
    };
    context.crypto = { randomUUID: () => "uuid" };
    context.alert = () => {};
    context.filterPDFHistory = () => {};
    context.loadPDFHistory = async () => {};

    vm.runInContext(supabaseSource, context);
    context.loadPDFHistory = async () => {};
    await context.window.downloadCombinedPDF();

    assert.equal(JSON.stringify(captured.table.body), JSON.stringify([[1, item.name, 2, "-"]]));
    assert.ok(captured.text.includes("Date: 09/02/2026"));
    assert.equal(captured.uploaded.site_name, "Family House");
    assert.equal(captured.uploaded.item_count, 1);
    assert.equal(captured.filename, "Family_House_site.pdf");
    assert.equal(pdfButton.disabled, false);
});

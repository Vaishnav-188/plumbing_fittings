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

function createValidationContext({ site = "Project", date = "2026-12-02" } = {}) {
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
        date: "2026-12-02"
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

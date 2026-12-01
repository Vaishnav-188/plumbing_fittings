import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../www/supabase.js", import.meta.url), "utf8");

function createHistoryContext({
    deletedInitially = false,
    updateError = null,
    page = "both"
} = {}) {
    const records = [{
        id: "pdf-1",
        site_name: "Family House",
        created_at: "2026-11-30T18:30:00.000Z",
        pdf_path: "family/pdf-1.pdf",
        file_name: "Family_House_site.pdf",
        item_count: 2,
        deleted_at: deletedInitially ? "2026-12-01T10:00:00.000Z" : null
    }];
    const calls = {
        removedPaths: [],
        updates: [],
        signedUrls: 0,
        signedPaths: [],
        activeLookups: 0
    };
    const listeners = {};
    const elements = new Map();
    const notifications = [];
    let confirmed = 0;
    let alertCount = 0;

    function element(id) {
        if (!elements.has(id)) {
            elements.set(id, {
                id,
                style: {},
                dataset: {},
                value: "",
                innerHTML: "",
                textContent: "",
                addEventListener(type, handler) {
                    listeners[`${id}:${type}`] = handler;
                }
            });
        }
        return elements.get(id);
    }

    function getPageElement(id) {
        if (page === "history" && id === "recycleBinList") return null;
        if (page === "recycle" && id === "pdfHistoryList") return null;
        return element(id);
    }

    const pdfHistoryList = getPageElement("pdfHistoryList");
    const recycleBinList = getPageElement("recycleBinList");
    const document = {
        getElementById: getPageElement,
        createElement() {
            return {
                innerText: "",
                classList: { add() {}, remove() {} },
                click() {},
                remove() {}
            };
        },
        body: {
            appendChild(node) {
                notifications.push(node.innerText);
            },
            removeChild() {}
        }
    };

    const client = {
        auth: {
            async getSession() {
                return { data: { session: { user: { id: "family-user" } } }, error: null };
            }
        },
        storage: {
            from(bucket) {
                assert.equal(bucket, "Plumbing-Fittings-Pdf's");
                return {
                    async remove(paths) {
                        calls.removedPaths.push(paths);
                        return { error: null };
                    },
                    async createSignedUrl(path) {
                        calls.signedUrls += 1;
                        calls.signedPaths.push(path);
                        return { data: { signedUrl: "https://example.test/signed" }, error: null };
                    }
                };
            }
        },
        from(table) {
            assert.equal(table, "saved_lists");
            return {
                select() {
                    const query = {
                        deletedOnly: false,
                        is(column, value) {
                            assert.equal(column, "deleted_at");
                            assert.equal(value, null);
                            return this;
                        },
                        not(column, operator, value) {
                            assert.equal(column, "deleted_at");
                            assert.equal(operator, "is");
                            assert.equal(value, null);
                            this.deletedOnly = true;
                            return this;
                        },
                        eq(column, id) {
                            assert.equal(column, "id");
                            this.id = id;
                            return this;
                        },
                        async order() {
                            return {
                                data: records
                                    .filter(record => this.deletedOnly
                                        ? record.deleted_at !== null
                                        : record.deleted_at === null)
                                    .map(record => ({ ...record })),
                                error: null
                            };
                        },
                        async maybeSingle() {
                            calls.activeLookups += 1;
                            const record = records.find(item =>
                                item.id === this.id && item.deleted_at === null
                            );
                            return { data: record ? { id: record.id } : null, error: null };
                        }
                    };
                    return query;
                },
                update(values) {
                    calls.updates.push(values);
                    return {
                        expectedDeleted: null,
                        eq(column, id) {
                            assert.equal(column, "id");
                            this.id = id;
                            return this;
                        },
                        is(column, value) {
                            assert.equal(column, "deleted_at");
                            assert.equal(value, null);
                            this.expectedDeleted = false;
                            return this;
                        },
                        not(column, operator, value) {
                            assert.equal(column, "deleted_at");
                            assert.equal(operator, "is");
                            assert.equal(value, null);
                            this.expectedDeleted = true;
                            return this;
                        },
                        select() {
                            return this;
                        },
                        async maybeSingle() {
                            const record = records.find(item => item.id === this.id);
                            if (updateError) return { data: null, error: updateError };
                            if (!record
                                || (this.expectedDeleted === false && record.deleted_at !== null)
                                || (this.expectedDeleted === true && record.deleted_at === null)) {
                                return { data: null, error: null };
                            }
                            record.deleted_at = values.deleted_at;
                            return { data: { id: record.id }, error: null };
                        }
                    };
                }
            };
        }
    };

    const window = {
        supabase: {
            createClient() {
                return client;
            }
        },
        formatDisplayDate(isoDate) {
            const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
            return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
        },
        location: { reload() {} },
        open() {
            return { close() {}, location: {} };
        }
    };
    const context = vm.createContext({
        window,
        document,
        showToast(message) {
            notifications.push(message);
        },
        confirm() {
            confirmed += 1;
            return true;
        },
        alert() {
            alertCount += 1;
        },
        console: { error() {}, log() {} },
        setTimeout() {},
        fetch: async () => ({ ok: true, blob: async () => new Blob(["pdf"]) }),
        URL: {
            createObjectURL() { return "blob:pdf"; },
            revokeObjectURL() {}
        }
    });

    context.filterPDFHistory = () => {};
    vm.runInContext(source, context);
    context.loadPDFHistory = window.loadPDFHistory;

    return {
        window,
        records,
        calls,
        listeners,
        pdfHistoryList,
        recycleBinList,
        notifications,
        get confirmed() { return confirmed; },
        get alertCount() { return alertCount; }
    };
}

test("soft delete retains metadata and Storage object while moving the PDF to the Recycle Bin", async () => {
    const state = createHistoryContext();
    await state.window.loadPDFHistory();
    assert.match(state.pdfHistoryList.innerHTML, /Family_House_site\.pdf/);
    assert.match(state.pdfHistoryList.innerHTML, /30\/11\/2026 at/);

    await state.window.deletePDFRecord("pdf-1");

    assert.deepEqual(state.calls.removedPaths, []);
    assert.equal(state.records.length, 1);
    assert.ok(state.records[0].deleted_at);
    assert.equal(state.calls.updates.length, 1);
    assert.match(state.pdfHistoryList.innerHTML, /No saved PDFs found/);
    assert.match(state.recycleBinList.innerHTML, /Family_House_site\.pdf/);
    assert.equal(state.confirmed, 1);
});

test("Recycle Bin lists deleted PDF details", async () => {
    const state = createHistoryContext({ deletedInitially: true });
    await state.window.loadPDFHistory();

    assert.match(state.pdfHistoryList.innerHTML, /No saved PDFs found/);
    assert.match(state.recycleBinList.innerHTML, /Family House/);
    assert.match(state.recycleBinList.innerHTML, /Family_House_site\.pdf/);
    assert.match(state.recycleBinList.innerHTML, /30\/11\/2026 at/);
    assert.match(state.recycleBinList.innerHTML, /Items:<\/strong> 2/);
    assert.match(state.recycleBinList.innerHTML, /data-action="restore"/);
});

test("PDF History loads correctly without a Recycle Bin container", async () => {
    const state = createHistoryContext({ page: "history" });

    await state.window.loadPDFHistory();

    assert.match(state.pdfHistoryList.innerHTML, /Family_House_site\.pdf/);
    assert.equal(state.recycleBinList, null);
});

test("Recycle Bin restores PDFs without a History container", async () => {
    const state = createHistoryContext({
        deletedInitially: true,
        page: "recycle"
    });

    await state.window.loadPDFHistory();
    await state.listeners["recycleBinList:click"]({
        target: {
            closest() {
                return { dataset: { action: "restore", id: "pdf-1" } };
            }
        }
    });

    assert.equal(state.pdfHistoryList, null);
    assert.equal(state.records[0].deleted_at, null);
    assert.match(state.recycleBinList.innerHTML, /Recycle Bin is empty/);
});

test("failed soft delete leaves metadata unchanged and record visible", async () => {
    const state = createHistoryContext({
        updateError: { message: "Database policy denied update." }
    });
    await state.window.loadPDFHistory();

    await state.window.deletePDFRecord("pdf-1");

    assert.deepEqual(state.calls.removedPaths, []);
    assert.equal(state.calls.updates.length, 1);
    assert.equal(state.records[0].deleted_at, null);
    assert.match(state.pdfHistoryList.innerHTML, /Family_House_site\.pdf/);
    assert.match(state.notifications.at(-1), /Database policy denied update/);
});

test("restore returns a deleted PDF to history and enables View and Download", async () => {
    const state = createHistoryContext({ deletedInitially: true });
    await state.window.loadPDFHistory();

    const restoreHandler = state.listeners["recycleBinList:click"];
    await restoreHandler({
        target: {
            closest() {
                return { dataset: { action: "restore", id: "pdf-1" } };
            }
        }
    });

    assert.equal(state.confirmed, 1);
    assert.equal(state.records.length, 1);
    assert.equal(state.records[0].deleted_at, null);
    assert.equal(state.calls.updates.length, 1);
    assert.equal(state.calls.updates[0].deleted_at, null);
    assert.deepEqual(state.calls.removedPaths, []);
    assert.match(state.pdfHistoryList.innerHTML, /Family_House_site\.pdf/);
    assert.match(state.recycleBinList.innerHTML, /Recycle Bin is empty/);

    const historyHandler = state.listeners["pdfHistoryList:click"];
    for (const action of ["view", "download"]) {
        await historyHandler({
            target: {
                closest() {
                    return { dataset: { action, id: "pdf-1" } };
                }
            }
        });
    }

    assert.equal(state.calls.signedUrls, 2);
    assert.deepEqual(state.calls.signedPaths, ["family/pdf-1.pdf", "family/pdf-1.pdf"]);
});

test("deleted entries cannot be viewed or downloaded through the history action handler", async () => {
    const state = createHistoryContext();
    await state.window.loadPDFHistory();
    await state.window.deletePDFRecord("pdf-1");

    const handler = state.listeners["pdfHistoryList:click"];
    for (const action of ["view", "download"]) {
        await handler({
            target: {
                closest() {
                    return { dataset: { action, id: "pdf-1" } };
                }
            }
        });
    }

    assert.equal(state.calls.signedUrls, 0);
    assert.equal(state.alertCount, 2);
});

test("stale history entries are checked against soft-delete state before signing", async () => {
    const state = createHistoryContext();
    await state.window.loadPDFHistory();
    state.records[0].deleted_at = "2026-12-02T00:00:00.000Z";

    await state.listeners["pdfHistoryList:click"]({
        target: {
            closest() {
                return { dataset: { action: "view", id: "pdf-1" } };
            }
        }
    });

    assert.equal(state.calls.signedUrls, 0);
    assert.equal(state.calls.activeLookups, 1);
});

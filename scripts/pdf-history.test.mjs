import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../www/supabase.js", import.meta.url), "utf8");

function createHistoryContext({ storageError = null } = {}) {
    const records = [{
        id: "pdf-1",
        site_name: "Family House",
        created_at: "2026-11-30T18:30:00.000Z",
        pdf_path: "family/pdf-1.pdf",
        file_name: "Family_House_site.pdf",
        item_count: 2,
        deleted_at: null
    }];
    const calls = { removedPaths: [], updates: [], signedUrls: 0, activeLookups: 0 };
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

    const pdfHistoryList = element("pdfHistoryList");
    const document = {
        getElementById: element,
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
                        return { error: storageError };
                    },
                    async createSignedUrl() {
                        calls.signedUrls += 1;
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
                        is(column, value) {
                            assert.equal(column, "deleted_at");
                            assert.equal(value, null);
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
                                    .filter(record => record.deleted_at === null)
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
                        eq(column, id) {
                            assert.equal(column, "id");
                            this.id = id;
                            return this;
                        },
                        is(column, value) {
                            assert.equal(column, "deleted_at");
                            assert.equal(value, null);
                            return this;
                        },
                        select() {
                            return this;
                        },
                        async maybeSingle() {
                            const record = records.find(item => item.id === this.id);
                            if (!record || record.deleted_at !== null) {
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
        fetch: async () => ({ ok: false }),
        URL: { createObjectURL() {}, revokeObjectURL() {} }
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
        notifications,
        get confirmed() { return confirmed; },
        get alertCount() { return alertCount; }
    };
}

test("successful deletion removes only the selected object and retains a soft-deleted record", async () => {
    const state = createHistoryContext();
    await state.window.loadPDFHistory();
    assert.match(state.pdfHistoryList.innerHTML, /Family_House_site\.pdf/);
    assert.match(state.pdfHistoryList.innerHTML, /30\/11\/2026 at/);

    await state.window.deletePDFRecord("pdf-1");

    assert.deepEqual(Array.from(state.calls.removedPaths[0]), ["family/pdf-1.pdf"]);
    assert.equal(state.records.length, 1);
    assert.ok(state.records[0].deleted_at);
    assert.deepEqual(state.calls.updates.length, 1);
    assert.match(state.pdfHistoryList.innerHTML, /No saved PDFs found/);
    assert.equal(state.confirmed, 1);
});

test("failed Storage deletion leaves metadata unchanged and record visible", async () => {
    const state = createHistoryContext({
        storageError: { message: "Storage policy denied deletion." }
    });
    await state.window.loadPDFHistory();

    await state.window.deletePDFRecord("pdf-1");

    assert.deepEqual(Array.from(state.calls.removedPaths[0]), ["family/pdf-1.pdf"]);
    assert.equal(state.calls.updates.length, 0);
    assert.equal(state.records[0].deleted_at, null);
    assert.match(state.pdfHistoryList.innerHTML, /Family_House_site\.pdf/);
    assert.match(state.notifications.at(-1), /Storage policy denied deletion/);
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


// =============================================
// PLUMBING FITTINGS - SUPABASE AND PDF SYSTEM
// =============================================


// 1. SUPABASE CONFIGURATION

const SUPABASE_URL =
    "https://dmkxrnpzwgizzqomjmer.supabase.co";

const SUPABASE_ANON_KEY =
    "sb_publishable_-JaVda_qLDDR3o3IcsiTHQ_3Z3CiX0c";

const PDF_BUCKET = "Plumbing-Fittings-Pdf's";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
);


// 2. SHARED HISTORY STATE

let savedPDFHistory = [];
let deletedPDFHistory = [];


// 3. HELPER: FORMAT DATE AS DD/MM/YYYY WITHOUT TIMEZONE CONVERSION

function formatDate(dateValue) {

    if (!dateValue) return "N/A";

    const isoDate = String(dateValue).slice(0, 10);
    return window.formatDisplayDate?.(isoDate) || "N/A";
}


// 4. HELPER: ESCAPE HTML

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}


// 5. LOGIN

document.getElementById("loginForm")?.addEventListener(
    "submit",
    async function (event) {

        event.preventDefault();

        const email =
            document.getElementById("loginEmail").value.trim();

        const password =
            document.getElementById("loginPassword").value;

        const message =
            document.getElementById("loginMessage");

        message.textContent = "Logging in...";

        const { data, error } =
            await supabaseClient.auth.signInWithPassword({
                email,
                password
            });

        if (error) {

            message.textContent = error.message;

            console.error("Login error:", error);

            return;
        }

        message.textContent = "Login successful!";

        showMainApplication();

        console.log("Logged in:", data.user.email);

        await loadPDFHistory();
    }
);


// 6. SHOW MAIN APPLICATION

function showMainApplication() {

    const loginSection = document.getElementById("loginSection");
    const mainApp = document.getElementById("mainApp");

    if (loginSection) loginSection.style.display = "none";
    if (mainApp) mainApp.style.display = "block";
}


// 7. CHECK EXISTING LOGIN SESSION

async function checkLoginSession() {
    const loginSection = document.getElementById("loginSection");
    const mainApp = document.getElementById("mainApp");
    if (!loginSection || !mainApp) return;

    const { data, error } =
        await supabaseClient.auth.getSession();

    if (error) {

        console.error("Session error:", error.message);

        return;
    }

    if (data.session) {

        showMainApplication();

        await loadPDFHistory();

    } else {

        loginSection.style.display = "block";

        mainApp.style.display = "none";
    }
}


// 8. LOGOUT

window.logoutUser = async function (skipConfirmation = false) {
    if (!skipConfirmation && !confirm("Are you sure you want to log out?")) {
        return;
    }

    const { error } =
        await supabaseClient.auth.signOut();

    if (error) {

        alert("Logout failed: " + error.message);

        return;
    }

    location.reload();
};


// 9. CLEAR CART

window.clearCart = function () {

    if (!confirm("Are you sure you want to clear the entire list?")) {
        return;
    }

    localStorage.removeItem("plumbing_cart_v1");

    location.reload();
};


// 10. GENERATE AND UPLOAD PDF

window.downloadCombinedPDF = async function () {

    const button =
        document.getElementById("generatePDFButton");

    try {

        // GET SELECTED ITEMS

        const cart = JSON.parse(
            localStorage.getItem("plumbing_cart_v1") || "[]"
        );

        if (!Array.isArray(cart) || cart.length === 0) {

            showToast("No items in the list!", true);

            return;
        }

        if (!window.validatePdfRequirements(cart)) {
            return;
        }

        button.disabled = true;
        button.textContent = "Generating PDF...";


        // VERIFY LOGIN

        const { data: sessionData, error: sessionError } =
            await supabaseClient.auth.getSession();

        if (sessionError || !sessionData.session) {

            alert("Please login before generating a PDF.");

            return;
        }


        // CREATE PDF

        const { jsPDF } = window.jspdf;

        const doc = new jsPDF();


        // DATE FORMAT

        const rawDate =
            window.parseDisplayDate(document.getElementById("date").value);

        const date = rawDate
            ? formatDate(rawDate)
            : "N/A";


        // SITE NAME

        const rawSite =
            document.getElementById("Site").value.trim();

        const site = rawSite
            ? rawSite + " site"
            : "N/A";


        // PDF HEADER

        doc.setFont("helvetica", "bold");

        doc.setFontSize(18);

        doc.text(
            "PLUMBING FITTINGS - COMBINED LIST",
            105,
            20,
            { align: "center" }
        );

        doc.setFontSize(12);

        doc.text(`Date: ${date}`, 200, 30, {
            align: "right"
        });

        doc.text(`Site: ${site}`, 14, 30);


        // PDF TABLE

        const tableBody = cart.map((item, index) => [

            index + 1,

            item.name,

            item.qty,

            item.category === "Extra Items" ? "-" : item.brand || "-"

        ]);

        doc.autoTable({

            startY: 40,

            head: [[
                "S.NO",
                "ITEM NAME",
                "QTY",
                "BRAND"
            ]],

            body: tableBody,

            theme: "grid",

            styles: {
                fontSize: 10
            }

        });


        // PDF FOOTER

        const finalY = doc.lastAutoTable.finalY + 20;

        doc.text("S. ANBALAGAN", 14, finalY);

        doc.text("9842513183", 14, finalY + 7);


        // FILE NAME

        let filename = "Plumbing_site.pdf";

        if (rawSite) {

            const formattedSite =
                rawSite.replace(/[\\/:*?"<>|]/g, "_")
                    .replace(/\s+/g, "_");

            filename = `${formattedSite}_site.pdf`;
        }


        // CONVERT PDF TO BLOB

        const pdfBlob = doc.output("blob");


        // UNIQUE STORAGE PATH

        const pdfPath =
            `${crypto.randomUUID()}_${filename}`;


        // UPLOAD TO PRIVATE SUPABASE STORAGE

        button.textContent = "Uploading PDF...";

        const { error: uploadError } =
            await supabaseClient.storage
                .from(PDF_BUCKET)
                .upload(pdfPath, pdfBlob, {

                    contentType: "application/pdf",

                    upsert: false

                });

        if (uploadError) {

            console.error("Upload error:", uploadError);

            alert("PDF upload failed: " + uploadError.message);

            return;
        }


        // SAVE PDF DETAILS IN DATABASE

        const { error: dbError } =
            await supabaseClient
                .from("saved_lists")
                .insert({

                    site_name: rawSite || "Unnamed Site",

                    pdf_path: pdfPath,

                    file_name: filename,

                    item_count: cart.length

                });

        if (dbError) {

            // Remove uploaded file if database insert fails

            await supabaseClient.storage
                .from(PDF_BUCKET)
                .remove([pdfPath]);

            console.error("Database error:", dbError);

            alert("Saving PDF details failed: " + dbError.message);

            return;
        }


        // DOWNLOAD LOCAL COPY

        doc.save(filename);


        // REFRESH CLOUD HISTORY

        await loadPDFHistory();

        showToast("PDF uploaded and downloaded successfully!");

        console.log("Saved PDF:", pdfPath);


    } catch (error) {

        console.error("PDF generation error:", error);

        alert("Something went wrong: " + error.message);

    } finally {

        button.disabled = false;

        button.textContent = "Download Combined PDF";
    }
};


// 11. LOAD PDF HISTORY FROM SUPABASE

window.loadPDFHistory = async function () {

    const container =
        document.getElementById("pdfHistoryList");
    const recycleBinContainer =
        document.getElementById("recycleBinList");

    if (!container && !recycleBinContainer) return;

    if (container) {
        container.innerHTML =
            '<p class="history-message">Loading saved PDFs...</p>';
    }
    if (recycleBinContainer) {
        recycleBinContainer.innerHTML =
            '<p class="history-message">Loading Recycle Bin...</p>';
    }

    const { data: sessionData, error: sessionError } =
        await supabaseClient.auth.getSession();

    if (sessionError) {
        console.error("History session error:", sessionError);
        if (container) {
            container.innerHTML =
                `<p class="history-error">Unable to verify your session: ${escapeHTML(sessionError.message)}</p>`;
        }
        if (recycleBinContainer) {
            recycleBinContainer.innerHTML =
                `<p class="history-error">Unable to verify your session: ${escapeHTML(sessionError.message)}</p>`;
        }
        return;
    }

    if (!sessionData.session) {
        savedPDFHistory = [];
        deletedPDFHistory = [];
        if (container) {
            container.innerHTML =
                '<p class="history-message">Login to view saved PDFs.</p>';
        }
        if (recycleBinContainer) {
            recycleBinContainer.innerHTML =
                '<p class="history-message">Login to view deleted PDFs.</p>';
        }
        return;
    }

    const { data, error } =
        await supabaseClient
            .from("saved_lists")
            .select(
                "id, site_name, created_at, pdf_path, file_name, item_count, deleted_at"
            )
            .is("deleted_at", null)
            .order("created_at", { ascending: false });


    let activeHistoryError = null;
    if (error) {

        console.error("History loading error:", error);
        activeHistoryError = error;
        savedPDFHistory = [];
    } else {
        savedPDFHistory = data || [];
    }

    const { data: deletedData, error: deletedError } =
        await supabaseClient
            .from("saved_lists")
            .select(
                "id, site_name, created_at, pdf_path, file_name, item_count, deleted_at"
            )
            .not("deleted_at", "is", null)
            .order("created_at", { ascending: false });

    if (deletedError) {
        console.error("Recycle Bin loading error:", deletedError);
        deletedPDFHistory = [];
    } else {
        deletedPDFHistory = deletedData || [];
    }

    window.filterPDFHistory();
    if (activeHistoryError) {
        if (container) {
            container.innerHTML =
                `<p class="history-error">Unable to load history: ${escapeHTML(activeHistoryError.message)}</p>`;
        }
    }
    if (deletedError) {
        if (recycleBinContainer) {
            recycleBinContainer.innerHTML =
                `<p class="history-error">Unable to load Recycle Bin: ${escapeHTML(deletedError.message)}</p>`;
        }
    }
};


// 12. DISPLAY PDF HISTORY

function displayPDFHistory(records) {

    const container =
        document.getElementById("pdfHistoryList");

    if (!container) return;


    if (!records.length) {

        container.innerHTML =
            '<p class="history-message">No saved PDFs found.</p>';

        return;
    }


    container.innerHTML = records.map(pdf => {

        const siteName = escapeHTML(pdf.site_name);

        const fileName = escapeHTML(pdf.file_name);

        const date = formatDate(pdf.created_at);

        const time = new Date(pdf.created_at)
            .toLocaleTimeString("en-IN", {
                hour: "2-digit",
                minute: "2-digit"
            });


        return `

            <article class="history-card">

                <div class="history-card-details">

                    <h3>${siteName}</h3>

                    <p>
                        <strong>Created:</strong>
                        ${date} at ${time}
                    </p>

                    <p>
                        <strong>PDF:</strong>
                        ${fileName}
                    </p>

                    <p>
                        <strong>Items:</strong>
                        ${Number(pdf.item_count) || 0}
                    </p>

                </div>


                <div class="history-card-actions">

                    <button
                        type="button"
                        class="btn btn-view"
                        data-action="view"
                        data-id="${escapeHTML(pdf.id)}"
                    >
                        View PDF
                    </button>

                    <button
                        type="button"
                        class="btn btn-download"
                        data-action="download"
                        data-id="${escapeHTML(pdf.id)}"
                    >
                        Download Again
                    </button>

                    <button
                        type="button"
                        class="btn btn-remove"
                        data-action="delete"
                        data-id="${escapeHTML(pdf.id)}"
                    >
                        Delete
                    </button>

                </div>

            </article>

        `;

    }).join("");
}

function displayDeletedPDFHistory(records) {

    const container =
        document.getElementById("recycleBinList");

    if (!container) return;

    if (!records.length) {
        container.innerHTML =
            '<p class="history-message">Recycle Bin is empty.</p>';
        return;
    }

    container.innerHTML = records.map(pdf => {

        const siteName = escapeHTML(pdf.site_name);
        const fileName = escapeHTML(pdf.file_name);
        const date = formatDate(pdf.created_at);
        const time = new Date(pdf.created_at)
            .toLocaleTimeString("en-IN", {
                hour: "2-digit",
                minute: "2-digit"
            });

        return `
            <article class="history-card recycle-bin-card">
                <div class="history-card-details">
                    <h3>${siteName}</h3>
                    <p><strong>Created:</strong> ${date} at ${time}</p>
                    <p><strong>PDF:</strong> ${fileName}</p>
                    <p><strong>Items:</strong> ${Number(pdf.item_count) || 0}</p>
                </div>
                <div class="history-card-actions">
                    <button
                        type="button"
                        class="btn btn-restore"
                        data-action="restore"
                        data-id="${escapeHTML(pdf.id)}"
                    >
                        Restore
                    </button>
                </div>
            </article>
        `;

    }).join("");
}


// 13. SEARCH PDF HISTORY

window.filterPDFHistory = function () {

    const searchInput =
        document.getElementById("historySearch");

    const searchValue =
        (searchInput?.value || "").toLowerCase().trim();


    const matchesSearch = pdf => (
        String(pdf.site_name || "").toLowerCase().includes(searchValue)
        || String(pdf.file_name || "").toLowerCase().includes(searchValue)
    );

    displayPDFHistory(savedPDFHistory.filter(matchesSearch));
    displayDeletedPDFHistory(deletedPDFHistory.filter(matchesSearch));
};

window.deletePDFRecord = async function (pdfId) {
    const record = savedPDFHistory.find(pdf =>
        String(pdf.id) === String(pdfId) && !pdf.deleted_at
    );
    if (!record) {
        showToast("PDF record not found or already deleted. Refresh history.", true);
        return;
    }

    if (!confirm(`Move the PDF for "${record.site_name}" to the Recycle Bin? You can restore it later.`)) return;

    try {
        const { data: sessionData, error: sessionError } =
            await supabaseClient.auth.getSession();
        if (sessionError) throw sessionError;
        if (!sessionData.session) {
            showToast("Please login before deleting a PDF.", true);
            return;
        }

        const deletedAt = new Date().toISOString();
        const { data, error: updateError } = await supabaseClient
            .from("saved_lists")
            .update({ deleted_at: deletedAt })
            .eq("id", record.id)
            .is("deleted_at", null)
            .select("id")
            .maybeSingle();

        if (updateError) {
            throw updateError;
        }
        if (!data) {
            throw new Error("The PDF record was not updated. Refresh history and try again.");
        }

        savedPDFHistory = savedPDFHistory.filter(pdf =>
            String(pdf.id) !== String(record.id)
        );
        deletedPDFHistory = [
            { ...record, deleted_at: deletedAt },
            ...deletedPDFHistory.filter(pdf => String(pdf.id) !== String(record.id))
        ];
        window.filterPDFHistory();
        showToast("PDF moved to the Recycle Bin.");
    } catch (error) {
        console.error("PDF soft-delete error:", error);
        showToast(error.message || "Unable to move the PDF to the Recycle Bin.", true);
    }
};

window.restorePDFRecord = async function (pdfId) {
    const record = deletedPDFHistory.find(pdf =>
        String(pdf.id) === String(pdfId) && Boolean(pdf.deleted_at)
    );
    if (!record) {
        showToast("Deleted PDF record not found. Refresh the Recycle Bin.", true);
        return;
    }

    if (!confirm(`Restore the PDF for "${record.site_name}"?`)) return;

    try {
        const { data: sessionData, error: sessionError } =
            await supabaseClient.auth.getSession();
        if (sessionError) throw sessionError;
        if (!sessionData.session) {
            showToast("Please login before restoring a PDF.", true);
            return;
        }

        const { data, error: updateError } = await supabaseClient
            .from("saved_lists")
            .update({ deleted_at: null })
            .eq("id", record.id)
            .not("deleted_at", "is", null)
            .select("id")
            .maybeSingle();

        if (updateError) throw updateError;
        if (!data) {
            throw new Error("The PDF record was not restored. Refresh the Recycle Bin and try again.");
        }

        deletedPDFHistory = deletedPDFHistory.filter(pdf =>
            String(pdf.id) !== String(record.id)
        );
        savedPDFHistory = [
            { ...record, deleted_at: null },
            ...savedPDFHistory.filter(pdf => String(pdf.id) !== String(record.id))
        ];
        window.filterPDFHistory();
        showToast("PDF restored successfully.");
    } catch (error) {
        console.error("PDF restore error:", error);
        showToast(error.message || "Unable to restore the PDF.", true);
    }
};

// 14. HISTORY SEARCH EVENT

document.getElementById("historySearch")
    ?.addEventListener("input", filterPDFHistory);


// 15. VIEW AND DOWNLOAD PDF

document.getElementById("pdfHistoryList")
    ?.addEventListener("click", async function (event) {

        const button =
            event.target.closest("button[data-action]");

        if (!button) return;


        const action = button.dataset.action;

        const record = savedPDFHistory.find(
            pdf => String(pdf.id) === String(button.dataset.id) && !pdf.deleted_at
        );

        if (!record) {

            alert("PDF record not found. Refresh history.");

            return;
        }


        if (action === "delete") {
            await window.deletePDFRecord(record.id);
            return;
        }

        if (action !== "view" && action !== "download") return;

        const newWindow =
            action === "view"
                ? window.open("about:blank", "_blank")
                : null;


        try {
            const { data: sessionData, error: sessionError } =
                await supabaseClient.auth.getSession();
            if (sessionError) throw sessionError;
            if (!sessionData.session) {
                throw new Error("Please login to view or download a PDF.");
            }

            const { data: activeRecord, error: recordError } =
                await supabaseClient
                    .from("saved_lists")
                    .select("id")
                    .eq("id", record.id)
                    .is("deleted_at", null)
                    .maybeSingle();

            if (recordError) throw recordError;
            if (!activeRecord) {
                throw new Error("This PDF has been deleted and is no longer available.");
            }

            const { data, error } =
                await supabaseClient.storage
                    .from(PDF_BUCKET)
                    .createSignedUrl(record.pdf_path, 60);


            if (error) throw error;


            if (action === "view") {

                if (newWindow) {

                    newWindow.location.href = data.signedUrl;

                } else {

                    alert("Please allow pop-ups to view the PDF.");

                }

            } else if (action === "download") {

                const response =
                    await fetch(data.signedUrl);

                if (!response.ok) {

                    throw new Error("Unable to download PDF.");

                }

                const blob = await response.blob();

                const downloadUrl =
                    URL.createObjectURL(blob);

                const link =
                    document.createElement("a");

                link.href = downloadUrl;

                link.download = record.file_name;

                document.body.appendChild(link);

                link.click();

                link.remove();

                setTimeout(() => {
                    URL.revokeObjectURL(downloadUrl);
                }, 1000);

            }

        } catch (error) {

            if (newWindow) newWindow.close();

            console.error("PDF action error:", error);

            alert("PDF error: " + error.message);

        }

    });

document.getElementById("recycleBinList")
    ?.addEventListener("click", async function (event) {
        const button = event.target.closest('button[data-action="restore"]');
        if (!button) return;
        await window.restorePDFRecord(button.dataset.id);
    });


// 16. INITIALIZE APPLICATION

if (/(?:[?&])logout=1(?:&|$)/.test(window.location.search || "")) {
    window.logoutUser(true);
} else {
    checkLoginSession();
}

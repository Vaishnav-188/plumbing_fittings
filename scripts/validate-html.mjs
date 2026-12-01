import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

function findHtmlFiles(directory) {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const path = resolve(directory, entry.name);
        if (entry.isDirectory()) {
            return findHtmlFiles(path);
        }
        return entry.isFile() && entry.name.endsWith(".html") ? [path] : [];
    });
}

const htmlFiles = findHtmlFiles(resolve("www")).sort();
if (htmlFiles.length === 0) {
    console.error("No HTML files found under www/");
    process.exitCode = 1;
} else {
    const validatorPath = resolve("node_modules/html-validate/bin/html-validate.mjs");
    const result = spawnSync(process.execPath, [validatorPath, ...htmlFiles], {
        stdio: "inherit"
    });

    if (result.error) {
        console.error("Failed to run html-validate:", result.error.message);
        process.exitCode = 1;
    } else {
        process.exitCode = result.status ?? 1;
    }
}

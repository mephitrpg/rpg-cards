const fs = require('fs');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

module.exports = async function downloadFile(url, dest) {
    console.log("  Downloading...");
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Failed to download ${url}: HTTP ${response.status} ${response.statusText}`);
    }
    if (!response.body) {
        throw new Error(`Failed to download ${url}: response has no body`);
    }
    await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(dest));
};

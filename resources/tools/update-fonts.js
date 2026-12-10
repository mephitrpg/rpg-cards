const fs = require('fs-extra');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { pipeline } = require('stream/promises');
const yauzl = require('yauzl');
const downloadFile = require('./download-file');

// Pin the build scripts to match our patched lockfile; the icon archive stays current.
const revision = '48c543d00cf9ea2a77cc85055986eb07a748a33f';
const sourceUrl = `https://github.com/seiyria/gameicons-font/archive/${revision}.zip`;
const fontLockfile = path.join(__dirname, 'gameicons-font.package-lock.json');
const fontFiles = ['game-icons.css', 'game-icons.eot', 'game-icons.ttf', 'game-icons.woff', 'game-icons.woff2'];

function extractArchive(archive, dest) {
    return new Promise((resolve, reject) => {
        yauzl.open(archive, { lazyEntries: true }, (error, zip) => {
            if (error) return reject(error);
            zip.on('error', reject);
            zip.on('end', resolve);
            zip.on('entry', async entry => {
                try {
                    const parts = entry.fileName.split('/').slice(1);
                    if (!parts.length || parts.some(part => part === '..' || part === '.')) {
                        zip.readEntry();
                        return;
                    }
                    const target = path.join(dest, ...parts);
                    if (entry.fileName.endsWith('/')) {
                        await fs.ensureDir(target);
                    } else {
                        await fs.ensureDir(path.dirname(target));
                        const input = await new Promise((res, rej) => zip.openReadStream(entry, (err, stream) => err ? rej(err) : res(stream)));
                        await pipeline(input, fs.createWriteStream(target));
                    }
                    zip.readEntry();
                } catch (err) {
                    zip.close();
                    reject(err);
                }
            });
            zip.readEntry();
        });
    });
}

function runNpm(args, cwd, env = process.env) {
    return new Promise((resolve, reject) => {
        // npm_execpath is provided by npm run and avoids shell quoting on Windows.
        const npmCli = process.env.npm_execpath;
        if (!npmCli) return reject(new Error('Run this script through npm run build'));
        const child = spawn(process.execPath, [npmCli, ...args], { cwd, env, stdio: 'inherit' });
        child.on('error', reject);
        child.on('exit', (code, signal) => code === 0 ? resolve() : reject(new Error(`npm ${args.join(' ')} failed (${signal || code})`)));
    });
}

async function main() {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rpg-cards-font-'));
    try {
        const archive = path.join(tempDir, 'source.zip');
        const source = path.join(tempDir, 'source');
        console.log('Fonts: downloading generator source');
        await fs.ensureDir(source);
        await downloadFile(sourceUrl, archive);
        await extractArchive(archive, source);
        // The upstream lockfile pins vulnerable glob/minimatch versions.
        // Keep the override and its resolved versions in sync with fontLockfile.
        const manifestPath = path.join(source, 'package.json');
        const manifest = await fs.readJson(manifestPath);
        manifest.overrides = { ...manifest.overrides, glob: '14.0.9' };
        await fs.writeJson(manifestPath, manifest, { spaces: 2 });
        await fs.copy(fontLockfile, path.join(source, 'package-lock.json'));
        console.log('Fonts: installing generator dependencies');
        await runNpm(['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], source);
        console.log('Fonts: building font');
        await runNpm(['run', 'build:icons'], source, { ...process.env, SKIP_CLIP: '1' });
        const generated = path.join(source, 'web', 'public', 'css');
        // Validate every file before changing the existing font directory.
        await Promise.all(fontFiles.map(file => fs.access(path.join(generated, file))));
        await fs.ensureDir('./generator/fonts');
        for (const file of fontFiles) await fs.copy(path.join(generated, file), path.join('./generator/fonts', file));
        console.log('Fonts: done');
    } finally {
        await fs.remove(tempDir);
    }
}

main().catch(error => {
    console.error('Fonts: error', error);
    process.exitCode = 1;
});

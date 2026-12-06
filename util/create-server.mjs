import * as esbuild from 'esbuild'
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import postcss from 'postcss';
import atImport from '../node_modules/argot-css/dist/processor/atImport.js';
import { argotCssParser} from '../node_modules/argot-css/dist/processor/parseStylesheet.js';
import postcssBundler from '@csstools/postcss-bundler';
import { bundleAsync as lightningcss } from 'lightningcss';
import module from 'node:module';

const require = module.createRequire(import.meta.url);
const postcssImport = require('postcss-import');
const strictParse = require('./postcss/strict-parse.cjs');

const CONTENT_TYPES = {
	'.html': 'text/html',
	'.txt': 'text/plain',
	'.xml': 'application/xml',
};

function index() {
	return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>Index</title>
</head>
<body>
	<ul>
		<li><a href="./native.html">native</a></li>
		<li><a href="./esbuild.html">esbuild</a></li>
		<li><a href="./lightningcss.html">lightningcss</a></li>
		<li><a href="./csstools-postcss-bundler.html">@csstools/postcss-bundler</a></li>
		<li><a href="./postcss-import.html">postcss-import</a></li>
		<li><a href="./argot.html">argot</a></li>
	</ul>
</body>
</html>
`
}

function html(bundle = 'native', extraClasses = []) {
	const classList = ['box', ...extraClasses].filter(Boolean).join(' ');

	return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>${bundle}</title>

	<style>
		@layer base {
			:where(.box) {
				width: 100px;
				height: 100px;
				background-color: red;
			}
		}
	</style>

	<link rel="stylesheet" href="style.css?bundle=${bundle}">
</head>
<body>
	<div class="donut-edge">
		<div class="donut-body">
			<div class="donut-hole">
				<div id="box" class="${classList}"></div>
			</div>
		</div>
	</div>
</body>
</html>
`
}

function readTextFileSync(testPath, name) {
	try {
		return fsSync.readFileSync(path.join(...testPath, name), 'utf8').trim();
	} catch {
		return '';
	}
}

export function createServer(testPath, imageWasRequestedCallback, serverErrorCallback, requestErrorCallback, cssWasRequestedCallback) {
	const charset = readTextFileSync(testPath, 'charset.txt');
	const extraClasses = readTextFileSync(testPath, 'extra-class.txt').split(/\s+/).filter(Boolean);

	const server = http.createServer(async (req, res) => {		
		const parsedUrl = new URL(req.url, 'http://localhost:8080');
		const pathname = decodeURIComponent(parsedUrl.pathname);
		const bundle = parsedUrl.searchParams.get('bundle');
		const backgroundColor = parsedUrl.searchParams.get('background-color');

		switch (pathname) {
			case '/':
				res.setHeader('Content-type', 'text/html');
				res.writeHead(200);
				res.end(index('native'));
				return;
			case '/native.html':
				res.setHeader('Content-type', 'text/html');
				res.writeHead(200);
				res.end(html('native', extraClasses));
				return;
			case '/csstools-postcss-bundler.html':
				res.setHeader('Content-type', 'text/html');
				res.writeHead(200);
				res.end(html('csstools-postcss-bundler', extraClasses));
				return;
			case '/postcss-import.html':
				res.setHeader('Content-type', 'text/html');
				res.writeHead(200);
				res.end(html('postcss-import', extraClasses));
				return;
			case '/lightningcss.html':
				res.setHeader('Content-type', 'text/html');
				res.writeHead(200);
				res.end(html('lightningcss', extraClasses));
				return;
			case '/esbuild.html':
				res.setHeader('Content-type', 'text/html');
				res.writeHead(200);
				res.end(html('esbuild', extraClasses));
				return;
			case '/argot.html':
				res.setHeader('Content-type', 'text/html');
				res.writeHead(200);
				res.end(html('argot', extraClasses));
				return;
			case '/style.css':
				res.setHeader('Content-type', charset ? `text/css; charset=${charset}` : 'text/css');
				res.writeHead(200);

				switch (bundle) {
					case 'native':
						res.end(await fs.readFile(path.join(...testPath, 'style.css')));
						return;

					case 'csstools-postcss-bundler':
						await postcss([
							postcssBundler(),
						]).process(await fs.readFile(path.join(...testPath, 'style.css'), 'utf8'), {
							parser: strictParse,
							from: path.join(...testPath, 'style.css'),
							to: path.join(...testPath, 'style.css'),
						}).then((result) => {
							res.end(result.css);
						}).catch((e) => {
							requestErrorCallback(e);

							res.end('');
						});
						return;
					case 'postcss-import':
						await postcss([
							postcssImport({
								skipDuplicates: false
							}),
						]).process(await fs.readFile(path.join(...testPath, 'style.css'), 'utf8'), {
							parser: strictParse,
							from: path.join(...testPath, 'style.css'),
							to: path.join(...testPath, 'style.css'),
						}).then((result) => {
							res.end(result.css);
						}).catch((e) => {
							requestErrorCallback(e);

							res.end('');
						});
						return;
					case 'lightningcss':
						try {
							let { code } = await lightningcss({
								filename: path.join(...testPath, 'style.css'),
								errorRecovery: true,
								resolver: {
									read(filePath) {
										return fsSync.readFileSync(filePath, 'utf8');
									},
									resolve(specifier, from) {
										if (/^https?:/.test(specifier)) {
											return { external: specifier };
										}
										return path.resolve(path.dirname(from), specifier);
									}
								}
							});

							res.end(code);
						} catch (e) {
							requestErrorCallback(e);

							res.end('');
						}

						return;
					case 'esbuild':
						try {
							const esBundle = await esbuild.build({
								entryPoints: [path.join(...testPath, 'style.css')],
								bundle: true,
								logLevel: 'silent',
								write: false,
								external: ['*.png']
							})

							res.end(esBundle.outputFiles[0].text);
						} catch (e) {
							requestErrorCallback(e);

							res.end('');
						}

						return;
					case 'argot':
						try {
							const source = path.resolve(...testPath, 'style.css');
							const result = await postcss([atImport()]).process(await fs.readFile(source, 'utf8'), {
								parser: argotCssParser,
								from: source,
							});

							res.end(result.css);
						} catch (e) {
							requestErrorCallback(e);

							res.end('');
						}

						return;
				}

				res.end('');
				return;

			default:
				if (pathname.endsWith('.css')) {
					if (backgroundColor) {
						res.setHeader('Content-type', 'text/css');
						res.writeHead(200);
						res.end(`.box { background-color: ${backgroundColor}; }`);
						return;
					}

					if (fileExistsWithCaseSync(path.join(...testPath, pathname.slice(1)))) {
						if (cssWasRequestedCallback) {
							cssWasRequestedCallback(pathname);
						}

						res.setHeader('Content-type', 'text/css');
						res.writeHead(200);
						res.end(await fs.readFile(path.join(...testPath, pathname.slice(1))));
						return;
					}
				}

				if (pathname.endsWith('.png')) {
					if (fileExistsWithCaseSync(path.join(...testPath, pathname.slice(1)))) {
						imageWasRequestedCallback();

						const responseContent = await fs.readFile(path.join(...testPath, pathname.slice(1)));

						res.setHeader('Content-type', 'image/png');
						res.setHeader('Content-length', responseContent.length);
						res.writeHead(200);

						
						res.end(responseContent);
						return;
					}
				}

				const contentType = CONTENT_TYPES[path.extname(pathname).toLowerCase()];
				if (contentType && fileExistsWithCaseSync(path.join(...testPath, pathname.slice(1)))) {
					res.setHeader('Content-type', contentType);
					res.writeHead(200);
					res.end(await fs.readFile(path.join(...testPath, pathname.slice(1))));
					return;
				}

				res.setHeader('Content-type', 'text/plain');
				res.writeHead(404);
				res.end('Not found');
				break;
		}
	});

	server.timeout = 100;

	server.on('error', (e) => {
		serverErrorCallback(e);
	});

	return server;
}

function fileExistsWithCaseSync(filepath) {
	const filename = path.basename(filepath);
	try {
		return fsSync.readdirSync(path.dirname(filepath)).some((x) => x === filename);
	} catch (_) {
		return false;
	}
}

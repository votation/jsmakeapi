// RUN THE JAVASCRIPT VERSION WITHOUT A BROWSER: node test/generate.js <project folder> <output folder> <FILES or -> files.sql...
const fs = require('fs'), path = require('path'), vm = require('vm');
const read = name => fs.readFileSync(name, 'utf8');
const scripts = ['sql', 'generator', 'write_php', 'write_openapi', 'write_js', 'defaults', 'lib_files', 'write_texts'].map(name => read(path.join(__dirname, `../js/${name}.js`)));
vm.runInThisContext(`${scripts.join('\n')}; Object.assign(globalThis, {readSql, readJson, generate, DEFAULT_RESPONSES, EXAMPLE_SQL});`);

require('child_process').execFileSync('node', [path.join(__dirname, 'copy_lib.js'), 'check'], {stdio: 'inherit'});

// Are the texts copied into defaults.js up to date?
const root = path.join(__dirname, '..');
if (JSON.stringify(DEFAULT_RESPONSES) != JSON.stringify(JSON.parse(read(`${root}/cfg/openapi_responses.json`)))) throw new Error('DEFAULT_RESPONSES differs from cfg/openapi_responses.json');
if (EXAMPLE_SQL != read(`${root}/example/club.sql`).replaceAll('`', '')) throw new Error('EXAMPLE_SQL differs from example/club.sql');
if (!read(`${root}/jsmakeapi.php`).includes(read(`${root}/js/overview.js`).split('\n').slice(2).join('\n'))) throw new Error("js/overview.js differs from the overview of jsmakeapi.php");

const [project, output, first, ...sqlFiles] = process.argv.slice(2);
const optional = name => fs.existsSync(`${project}/${name}`) ? readJson(name, read(`${project}/${name}`)) : undefined;
const codes = {};
if (fs.existsSync(`${project}/codecustom`))
	for (const name of fs.readdirSync(`${project}/codecustom`)) codes[`codecustom/${name}`] = read(`${project}/codecustom/${name}`);
const texts = {};
if (fs.existsSync(`${project}/lib/lang`))
	for (const name of fs.readdirSync(`${project}/lib/lang`)) texts[`lib/lang/${name}`] = read(`${project}/lib/lang/${name}`);
const structure = readSql(sqlFiles.map(name => ({name, text: read(name)})));
const result = generate({bases: structure.bases, site: optional('cfg/site.jsonc'), responses: optional('cfg/openapi_responses.json') ?? DEFAULT_RESPONSES,
	extraPaths: optional('cfg/openapi_paths.json'), codes, texts, firstRun: first == 'FILES'});
for (const warning of [...structure.warnings, ...result.warnings]) console.log(warning);
for (const {name, text} of result.files)
{
	fs.mkdirSync(path.dirname(`${output}/${name}`), {recursive: true});
	fs.writeFileSync(`${output}/${name}`, text);
}
console.log(`${result.files.length} files`);

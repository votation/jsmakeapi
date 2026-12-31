// THE PAGE: open files, show the result, download the archive
// The only files read are the ones chosen here. No function of this page sends data.

// WHAT IS OPEN
const project = {
	sql: [], // .sql files: {name, text, used}
	bases: new Map(), // the structure read in these files
	responses: DEFAULT_RESPONSES,
	extraPaths: {},
	codes: {}, // fragments of codecustom/
	siteFound: false, // was cfg/site.jsonc in the folder?
	saved: false, // is it in the local storage?
	edited: false, // has the structure been changed in the editor?
	files: [] // last result
};

const byId = id => document.getElementById(id);

// Create an HTML element. The text is never read as HTML
function node(parent, tag, text = '', properties = {}) {
	const element = Object.assign(document.createElement(tag), properties);
	if (text) element.textContent = text;
	parent.append(element);
	return element;
}

function message(text, className = 'warning') { node(byId('messages'), 'p', text, {className}); }

function showTab(name) {
	for (const button of document.querySelectorAll('nav button'))
	{
		button.classList.toggle('current', button.dataset.tab == name);
		byId(button.dataset.tab).hidden = button.dataset.tab != name;
	}
	if (name == 'design') designerShow();
}

// OPEN FILES: [{name, text}], with a name relative to the project folder
function openProject(files, title = '') {
	byId('title').value = title;
	const find = name => files.find(file => file.name == name)?.text;
	try
	{
		project.responses = find('cfg/openapi_responses.json') ? readJson('cfg/openapi_responses.json', find('cfg/openapi_responses.json')) : DEFAULT_RESPONSES;
		project.extraPaths = find('cfg/openapi_paths.json') ? readJson('cfg/openapi_paths.json', find('cfg/openapi_paths.json')) : {};
	}
	catch (error) { return alert(error.message); }
	project.codes = Object.fromEntries(files.filter(file => file.name.startsWith('codecustom/')).map(file => [file.name, file.text]));
	// Migrations change an existing database: unchecked, because the final structure is usually in the other files
	project.sql = files.filter(file => file.name.endsWith('.sql')).map(file => ({...file, used: !/migration/i.test(file.name)}));
	project.siteFound = Boolean(find('cfg/site.jsonc'));
	readStructure(find('cfg/site.jsonc') ?? find('cfg/site.example.jsonc'));
}

// READ THE STRUCTURE in the checked files. site = text of the settings, if there are any
function readStructure(site, edited = false) {
	const {bases, positions, warnings} = readSql(project.sql.filter(file => file.used));
	project.bases = bases;
	project.edited = edited;
	designerOpen(positions);
	byId('site').value = site ?? defaultSite([...bases.keys()]);
	forgetResult();
	saveProject();

	const list = byId('open_list');
	list.replaceChildren();
	if (!project.sql.length) return node(list, 'p', 'No .sql file found.', {className: 'warning'});
	node(list, 'h2', '.sql files read');
	for (const file of project.sql)
	{
		const label = node(node(list, 'div'), 'label');
		node(label, 'input', '', {type: 'checkbox', checked: file.used, onchange: event => { file.used = event.target.checked; readStructure(site); }});
		label.append(` ${file.name}`);
	}
	node(list, 'h2', 'Structure found');
	for (const [base, tables] of bases) node(list, 'p', `${base}: ${tables.size} table(s), ${[...tables.keys()].sort().join(', ')}`);
	for (const warning of warnings) node(list, 'p', warning, {className: 'warning'});
	node(list, 'button', 'Show the diagram', {className: 'main', onclick: () => showTab('design')});
	list.append(' ');
	node(list, 'button', 'Generate', {onclick: () => showTab('generate')});
}

// Settings suggested when the folder has none
function defaultSite(bases) {
	return `// Suggested settings. Every possible rule is explained in cfg/site.example.jsonc
{
	"databases": ${JSON.stringify(bases)},
	"folder": "{base}.example.org",
	"js_file": "lib/generated.js",
	"js_library": "lib/common.js",
	"language": "en",
	"languages": ["en"],
	"api_info": {"title": "API {base}", "description": "API {base}", "email": "contact@example.org"},
	"visitor_tables": {},
	"admin_fields": {},
	"external_references": {}
}
`;
}

// When the editor adds a database, add it to the suggested settings. The rest of the text is left alone
function updateSiteBases() {
	byId('site').value = byId('site').value.replace(/"databases": \[.*?\]/, () => `"databases": ${JSON.stringify([...project.bases.keys()])}`);
}

// Write a rule in the settings when the editor changes it. Returns false if the rule is spread over several lines: it is left alone
function setSiteRule(name, value) {
	const site = byId('site');
	const line = new RegExp(`^(\\s*"${name}": )[{[].*[\\]}](,?)$`, 'm');
	if (line.test(site.value)) site.value = site.value.replace(line, (all, start, end) => start + JSON.stringify(value) + end);
	else if (site.value.includes(`"${name}"`)) return false;
	else site.value = site.value.replace(/^\{/m, () => `{\n	"${name}": ${JSON.stringify(value)},`);
	return true;
}

// The value of a rule, {} if the settings cannot be read for now
function siteRule(name) {
	try { return readJson('Settings', byId('site').value)[name] ?? {}; }
	catch { return {}; }
}

// KEEP THE PROJECT in the local storage of the browser: it stays on this computer, and it is there again next time
const STORAGE = 'jsmakeapi';
function saveProject() {
	const {extraPaths, codes, siteFound, edited, responses} = project;
	const saved = {title: byId('title').value, sql: allSql(), site: byId('site').value, extraPaths, codes, siteFound, edited, responses: responses === DEFAULT_RESPONSES ? null : responses};
	try { localStorage.setItem(STORAGE, JSON.stringify(saved)); project.saved = true; }
	catch { project.saved = false; } // storage full or refused by the browser
	byId('storage').textContent = project.saved ? 'Saved in the local storage of this browser, on this computer only.' : 'This browser cannot save the project: download your files before leaving.';
	byId('forget').hidden = !project.saved;
	document.title = `${byId('title').value.trim() || 'jsmakeapi'}: make your API in a minute`;
}

function restoreProject() {
	let saved = null;
	try { saved = JSON.parse(localStorage.getItem(STORAGE)); }
	catch { return; }
	if (!saved) return;
	const {extraPaths, codes, siteFound, responses} = saved;
	Object.assign(project, {extraPaths, codes, siteFound, responses: responses ?? DEFAULT_RESPONSES, sql: [{name: 'project saved in this browser', text: saved.sql, used: true}]});
	byId('title').value = saved.title ?? '';
	readStructure(saved.site, saved.edited);
	showTab('design');
}

// GENERATE, then show the warnings, the overview and the files
function forgetResult() {
	project.files = [];
	byId('generate_zip').disabled = true;
	for (const id of ['messages', 'overview', 'files']) byId(id).replaceChildren();
}

function runGenerator() {
	forgetResult();
	let result;
	try
	{
		result = generate({
			bases: project.bases,
			site: readJson('Settings', byId('site').value),
			responses: project.responses,
			extraPaths: project.extraPaths,
			codes: project.codes,
			firstRun: byId('first_run').checked
		});
	}
	catch (error) { return message(error.message); }
	for (const warning of result.warnings) message(warning);

	project.files = result.files;
	if (!project.siteFound) project.files.push({name: 'cfg/site.jsonc', text: byId('site').value});
	if (!result.overview.length) return;
	// The edited structure goes with the rest, otherwise it would be lost
	if (project.edited) for (const [base, tables] of project.bases) project.files.push({name: `sql/${base}.sql`, text: writeSql(base, tables, designer.positions)});
	message(`${project.files.length} files written in this page.`, 'success');
	byId('generate_zip').disabled = false;
	OVERVIEW = result.overview;
	overviewShow();

	const list = byId('files');
	node(list, 'h2', 'Files');
	const show = ({name, text}) => {
		const details = node(list, 'details');
		node(details, 'summary', `${name} (${text.split('\n').length} lines)`);
		details.ontoggle = () => { if (details.open && !details.querySelector('pre')) node(details, 'pre', text); };
	};
	project.files.filter(file => !file.name.startsWith('codecustom/')).forEach(show);
	show({name: 'Texts to translate, not in the archive', text: result.translations.join('\n')});
}

// The archive has the title of the project, without the characters that Windows or macOS refuse in a file name
function archiveName() {
	return byId('title').value.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '') || 'jsmakeapi';
}

// DOWNLOAD a file made in the page
function download(name, blob) {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(blob);
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// THE BUTTONS
for (const button of document.querySelectorAll('nav button')) button.onclick = () => showTab(button.dataset.tab);

byId('open_folder').onchange = async event => {
	const useful = /^(.*\.sql|cfg\/(site|site\.example)\.jsonc|cfg\/openapi_(paths|responses)\.json|codecustom\/[^/]+\.php)$/;
	const files = [];
	const folder = event.target.files[0]?.webkitRelativePath.split('/')[0]; // its name becomes the title of the project
	for (const file of event.target.files)
	{
		const name = file.webkitRelativePath.split('/').slice(1).join('/'); // without the name of the chosen folder
		if (useful.test(name)) files.push({name, text: await file.text()});
	}
	event.target.value = '';
	openProject(files, folder);
};
byId('open_files').onchange = async event => {
	const files = [];
	for (const file of event.target.files) files.push({name: file.name, text: await file.text()});
	event.target.value = '';
	openProject(files);
};
byId('open_example').onclick = () => openProject([{name: 'example/club.sql', text: EXAMPLE_SQL}]);
byId('open_empty').onclick = () => {
	openProject([]);
	showTab('design');
	addBase();
};
// Do not lose an edited diagram by closing the page
addEventListener('beforeunload', event => { if (project.edited && !project.saved) event.preventDefault(); });
byId('site').oninput = byId('title').oninput = saveProject;
byId('forget').onclick = () => {
	if (!confirm('Delete the project from this browser? Files you have downloaded are not touched.')) return;
	localStorage.removeItem(STORAGE);
	project.edited = false;
	byId('title').value = '';
	location.reload();
};
byId('generate_run').onclick = runGenerator;
byId('generate_zip').onclick = () => download(`${archiveName()}.zip`, zipFile(project.files));

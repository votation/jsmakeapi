// THE SERVERS: one box per server, with its tables. A server is a database and the API that serves it.
// Seen from the structure editor with "All servers". A link between two servers is not known by MySQL:
// it is written in the settings of the site, under external_references, and the API checks it.

const ALL_SERVERS = '*'; // value of designer.base when all the servers are shown

// The table of another server a field points to: "shop.products", '' if there is none
const externalLink = (table, field) => siteRule('external_references')[table.base]?.[table.name]?.[field] ?? '';

// All the links between servers, as [{from: 'shop.orders', field, to: 'club.citizens'}]
function externalLinks() {
	const links = [];
	for (const [base, tables] of Object.entries(siteRule('external_references')))
		for (const [table, fields] of Object.entries(tables))
			for (const [field, to] of Object.entries(fields)) links.push({from: `${base}.${table}`, field, to});
	return links;
}

// Write the whole list back in the settings
function writeExternalLinks(links) {
	const rule = {};
	for (const {from, field, to} of links)
	{
		const [base, table] = from.split('.');
		((rule[base] ??= {})[table] ??= {})[field] = to;
	}
	if (!setSiteRule('external_references', rule)) alert('external_references is spread over several lines in your settings: change it there by hand.');
}

function setExternalLink(table, field, to) {
	const from = `${table.base}.${table.name}`;
	const links = externalLinks().filter(link => (link.from != from) || (link.field != field));
	writeExternalLinks(to ? [...links, {from, field, to}] : links);
}

// Follow a change of name, or forget the links when name is ''. what: 'club.', 'club.outings' or 'club.outings.title'
function updateExternalLinks(what, name) {
	const links = externalLinks();
	if (!links.length) return;
	const rename = path => what.endsWith('.') ? (path.startsWith(what) ? name + path.slice(what.length) : path) : (path == what ? name : path);
	const updated = links.map(({from, field, to}) => {
		const full = rename(`${from}.${field}`); // the field itself
		return full ? {from: rename(full.split('.').slice(0, 2).join('.')), field: full.split('.')[2], to: rename(to)} : null;
	});
	const kept = name ? updated : updated.filter(link => link && link.from && link.to);
	if (JSON.stringify(kept) != JSON.stringify(links)) writeExternalLinks(kept);
}

//========================================================================
// CHANGING THE SERVERS
//========================================================================
function renameServer(base, name) {
	const move = key => key.startsWith(`${base}.`) ? `${name}.${key.slice(base.length + 1)}` : key;
	project.bases = new Map([...project.bases].map(([other, tables]) => [other == base ? name : other, tables]));
	for (const table of project.bases.get(name).values())
	{
		table.base = name;
		for (const key of table.foreignKeys) if (key.base == base) key.base = name;
	}
	designer.positions = Object.fromEntries(Object.entries(designer.positions).map(([key, place]) => [move(key), place]));
	project.codes = Object.fromEntries(Object.entries(project.codes).map(([file, code]) => [file.replace(`codecustom/${base}_`, () => `codecustom/${name}_`), code]));
	updateExternalLinks(`${base}.`, `${name}.`);
}

function removeServer(base) {
	project.bases.delete(base);
	writeExternalLinks(externalLinks().filter(link => ![link.from, link.to].some(path => path.startsWith(`${base}.`))));
}

//========================================================================
// SHOWING THE SERVERS
//========================================================================
function openServer(base, table = '') {
	Object.assign(designer, {base, table, field: ''});
	designerShow();
}

function drawServers() {
	const paper = byId('paper');
	paper.replaceChildren();
	const boxes = new Map();
	let x = 24, y = 24, lowest = 24;
	for (const [base, tables] of project.bases)
	{
		const box = node(paper, 'div', '', {className: 'box server'});
		const title = node(box, 'div', '', {className: 'box_title'});
		node(title, 'button', base, {className: 'box_name', title: 'Open this server', onclick: () => openServer(base)});
		for (const name of tables.keys())
			if (!HIDDEN_TABLES.includes(name)) node(box, 'button', name, {className: 'box_field', onclick: () => openServer(base, name)}).dataset.field = name;
		// Two servers per line, so that a link never passes behind a third one
		placeBox(box, [x, y]);
		lowest = Math.max(lowest, y + box.offsetHeight);
		boxes.set(base, box);
		if (boxes.size % 2) x += 380;
		else { x = 24; y = lowest + 40; }
	}
	if (!boxes.size) node(paper, 'p', 'No server yet. Create one, or open .sql files.', {className: 'note'});

	const svg = drawingArea(boxes);
	for (const {from, field, to} of externalLinks())
	{
		const [base, table] = from.split('.'), [toBase, toTable] = to.split('.');
		const line = (box, name) => [...box?.querySelectorAll('.box_field') ?? []].find(other => other.dataset.field == name);
		const start = line(boxes.get(base), table), end = line(boxes.get(toBase), toTable);
		if (start && end) drawLink(svg, boxes.get(base), start, boxes.get(toBase), end, true, `${from}.${field} points to ${to}`);
	}
}

function drawServerPanel() {
	const panel = byId('panel');
	panel.replaceChildren();
	node(panel, 'p', 'Click a server to draw its tables. To link two servers, open a table and choose which record a field points to.', {className: 'note'});
	for (const base of project.bases.keys())
	{
		node(panel, 'h3', base);
		formLine(panel, 'Name', 'input', {value: base}, value => {
			const name = cleanName(value);
			if (name && !project.bases.has(name)) renameServer(base, name);
		});
		node(panel, 'button', 'Delete the server', {className: 'danger', onclick: () => edit(() => removeServer(base))});
	}
}

// Everything is loaded: reopen the project of the last visit
restoreProject();

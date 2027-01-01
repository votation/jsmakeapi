let OVERVIEW = []; // filled by page.js

//========================================================================
// OVERVIEW OF THE TABLES AND METHODS
// OVERVIEW comes from the generator: one line per table, with who can call each method and the code blocks written by hand
//========================================================================
const METHODS = {search:'Search (GET)', get:'Read one (GET)', my:'My records (GET)', post:'Add (POST)', put:'Edit (PUT)', delete:'Delete (DELETE)', count:'Count (GET)', summary:'Summary (GET)'};
const ACCESS = {visitor:'visitor', citizen:'account', owner:'own records', admin:'admin', all:'everyone, each block answers someone else'};
const HOOKS = {A:'before the checks', B:'before the SQL', C:'after the SQL'};
const READERS = {A:'visitor', B:'user', C:'administrator'}; // shown when the mouse is over a block of the summary
const AUDIENCES = {A:'for visitors', B:'for logged-in accounts', C:'for administrators'}; // in the summary, each block answers someone else
const hookText = (method, hook) => T(((method == 'summary') ? AUDIENCES : HOOKS)[hook]);
const STATES = {integrated:'✓ integrated', waiting:'… on hold', error:'✕ syntax error'};

// CREATE AN HTML ELEMENT with a text (never read as HTML) and a class
function overviewNode(parent, tag, text = '', className = '') {
	const node = document.createElement(tag);
	node.textContent = text;
	node.className = className;
	parent.appendChild(node);
	return node;
}

// ONE CELL: who can call the method, and the state of its code blocks
function overviewCell(line, row, method) {
	const access = row.access[method];
	if (!access) return overviewNode(line, 'td', '–', 'none');
	if (row.disabled.includes(method)) return overviewNode(line, 'td', T('disabled'), 'none');
	const cell = overviewNode(line, 'td', '', access);
	const star = (row.online && ['search', 'get'].includes(method)) ? '*' : '';
	// The summary is for everyone: only its three blocks are shown
	const button = overviewNode(cell, 'button', (access == 'all') ? '' : T(ACCESS[access]) + star, 'call');
	button.title = T(METHODS[method]) + ' ' + row.table + ': ' + T('see details');
	button.onclick = () => overviewDetail(row, method);
	if (method == 'count') return; // counting has no code block
	for (const hook in HOOKS)
	{
		const code = row.codes[method]?.[hook];
		const mark = code ? STATES[code.state][0] : '';
		const box = overviewNode(button, 'span', hook + mark, 'hook ' + (code ? code.state : ''));
		if (access == 'all') box.title = T(READERS[hook]);
	}
}

// THE TABLE, with the lines that pass the filters
function overviewTable() {
	const all = OVERVIEW.flatMap(row => Object.values(row.codes)).flatMap(hooks => Object.values(hooks));
	const count = state => all.filter(code => code.state == state).length;
	document.getElementById('overview_title').textContent = T`Overview: ${new Set(OVERVIEW.map(row => row.base)).size} server(s), ${OVERVIEW.length} table(s). Code blocks: ${count('integrated')} integrated, ${count('waiting')} on hold, ${count('error')} with errors`;
	const text = document.getElementById('overview_text').value.toLowerCase();
	const state = document.getElementById('overview_state').value;
	const rows = OVERVIEW.filter(row => {
		const codes = Object.values(row.codes).flatMap(hooks => Object.values(hooks));
		return (row.base + ' ' + row.table + ' ' + row.comment).toLowerCase().includes(text)
			&& ((state == '') || codes.some(code => (state == 'all') || (code.state == state)));
	});

	const table = document.getElementById('overview_table');
	table.replaceChildren();
	const head = overviewNode(table, 'tr');
	for (const title of ['Table', 'Type', 'Fields', ...Object.values(METHODS)]) overviewNode(head, 'th', T(title));

	let base = '';
	for (const row of rows)
	{
		if (row.base != base)
		{
			base = row.base;
			const server = overviewNode(overviewNode(table, 'tr', '', 'server'), 'td', T`${base} (${rows.filter(other => other.base == base).length} table(s))`);
			server.colSpan = 11;
		}
		const line = overviewNode(table, 'tr');
		overviewNode(line, 'td', row.table).title = row.comment;
		overviewNode(line, 'td', row.comment.match(/^\[(.*?)\]/)?.[1] || '');
		overviewNode(line, 'td', row.fields).style.textAlign = 'right';
		for (const method in METHODS) overviewCell(line, row, method);
	}
	if (!rows.length) overviewNode(table, 'tr', T('No table matches.'));
}

// THE DETAILS OF A METHOD: address, right, and the three code blocks
function overviewDetail(row, method) {
	document.getElementById('overview_detail')?.remove();
	const detail = overviewNode(document.getElementById('overview'), 'div');
	detail.id = 'overview_detail';
	const close = overviewNode(detail, 'button', T('Close'));
	close.style.float = 'right';
	close.onclick = () => detail.remove();
	overviewNode(detail, 'h2', T(METHODS[method]) + ': ' + row.table);
	overviewNode(detail, 'p', row.comment);
	overviewNode(detail, 'p', T('Address:') + ' ' + row.folder + '/apiV1/' + method + '/' + row.table.slice(0, -1) + '/');
	overviewNode(detail, 'p', T('Open to:') + ' ' + T(ACCESS[row.access[method]]) + (row.online && ['search', 'get'].includes(method) ? T(', only for published records') : ''));
	if (method == 'count') return;
	if (typeof drawCodeEditor == 'function') return drawCodeEditor(detail, row, method); // in the page of the tool, see codes.js
	overviewNode(detail, 'p', 'To write a code block, edit its file in your text editor, then reload this page.');
	for (const hook in HOOKS)
	{
		const code = row.codes[method]?.[hook];
		overviewNode(detail, 'h3', hook + ', ' + hookText(method, hook) + ': ' + (code ? STATES[code.state] : 'empty'));
		overviewNode(detail, 'div', 'codecustom/' + row.base + '_' + row.table + '_' + method + '_' + hook + '.php');
		if (code?.error) overviewNode(detail, 'b', code.error);
		if (code) overviewNode(detail, 'pre', code.code);
	}
}

// THE TITLE, THE FILTERS, THE LEGEND
function overviewShow() {
	const box = document.getElementById('overview');
	box.replaceChildren();
	overviewNode(box, 'h2').id = 'overview_title';

	const filters = overviewNode(box, 'p');
	const text = overviewNode(filters, 'input');
	text.id = 'overview_text';
	text.placeholder = T('Find a table');
	text.oninput = overviewTable;
	const state = overviewNode(filters, 'select');
	state.id = 'overview_state';
	const choices = {'':'All tables', all:'With a code block', ...STATES};
	for (const value in choices) overviewNode(state, 'option', T(choices[value])).value = value;
	state.onchange = overviewTable;

	const legend = overviewNode(box, 'table').insertRow();
	overviewNode(legend, 'td', T('Who can call:'));
	overviewNode(legend, 'td', T('visitor (no account)'), 'visitor');
	overviewNode(legend, 'td', T('logged-in account'), 'citizen');
	overviewNode(legend, 'td', T('account, on its own records'), 'owner');
	overviewNode(legend, 'td', T('administrators only'), 'admin');
	overviewNode(box, 'p', T('An administrator of the table can do everything. * Visitors only see published records. Click a cell to write the code of a method: blocks A, B and C.'));
	overviewNode(box, 'table').id = 'overview_table';
	overviewTable();
}

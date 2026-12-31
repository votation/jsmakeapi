let OVERVIEW = []; // filled by page.js

//========================================================================
// OVERVIEW OF THE TABLES AND METHODS
// OVERVIEW comes from the generator: one line per table, with who can call each method and the fragments written by hand
//========================================================================
const METHODS = {search:'Search', get:'Read one', my:'My records', post:'Add', put:'Edit', delete:'Delete', count:'Count'};
const ACCESS = {visitor:'visitor', citizen:'account', owner:'own records', admin:'admin'};
const HOOKS = {A:'before the checks', B:'before the SQL', C:'after the SQL'};
const STATES = {integrated:'✓ integrated', waiting:'… on hold', error:'✕ syntax error'};

// CREATE AN HTML ELEMENT with a text (never read as HTML) and a class
function overviewNode(parent, tag, text = '', className = '') {
	const node = document.createElement(tag);
	node.textContent = text;
	node.className = className;
	parent.appendChild(node);
	return node;
}

// ONE CELL: who can call the method, and the state of its fragments
function overviewCell(line, row, method) {
	const access = row.access[method];
	if (!access) return overviewNode(line, 'td', '–', 'none');
	if (row.disabled.includes(method)) return overviewNode(line, 'td', 'disabled', 'none');
	const cell = overviewNode(line, 'td', '', access);
	const star = (row.online && ['search', 'get'].includes(method)) ? '*' : '';
	const button = overviewNode(cell, 'button', ACCESS[access] + star, 'call');
	button.title = METHODS[method] + ' ' + row.table + ': see details';
	button.onclick = () => overviewDetail(row, method);
	if (method == 'count') return; // counting has no fragment
	for (const hook in HOOKS)
	{
		const code = row.codes[method]?.[hook];
		const mark = code ? STATES[code.state][0] : '';
		overviewNode(button, 'span', hook + mark, 'hook ' + (code ? code.state : ''));
	}
}

// THE TABLE, with the lines that pass the filters
function overviewTable() {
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
	for (const title of ['Table', 'Type', 'Fields', ...Object.values(METHODS)]) overviewNode(head, 'th', title);

	let base = '';
	for (const row of rows)
	{
		if (row.base != base)
		{
			base = row.base;
			const server = overviewNode(overviewNode(table, 'tr', '', 'server'), 'td', base + ' (' + rows.filter(other => other.base == base).length + ' table(s))');
			server.colSpan = 10;
		}
		const line = overviewNode(table, 'tr');
		overviewNode(line, 'td', row.table).title = row.comment;
		overviewNode(line, 'td', row.comment.match(/^\[(.*?)\]/)?.[1] || '');
		overviewNode(line, 'td', row.fields).style.textAlign = 'right';
		for (const method in METHODS) overviewCell(line, row, method);
	}
	if (!rows.length) overviewNode(table, 'tr', 'No table matches.');
}

// THE DETAILS OF A METHOD: address, right, and the three fragments
function overviewDetail(row, method) {
	document.getElementById('overview_detail')?.remove();
	const detail = overviewNode(document.getElementById('overview'), 'div');
	detail.id = 'overview_detail';
	const close = overviewNode(detail, 'button', 'Close');
	close.style.float = 'right';
	close.onclick = () => detail.remove();
	overviewNode(detail, 'h2', METHODS[method] + ': ' + row.table);
	overviewNode(detail, 'p', row.comment);
	overviewNode(detail, 'p', 'Address: ' + row.folder + '/apiV1/' + method + '/' + row.table.slice(0, -1) + '/');
	overviewNode(detail, 'p', 'Open to: ' + ACCESS[row.access[method]] + (row.online && ['search', 'get'].includes(method) ? ', only for published records' : ''));
	if (method == 'count') return;
	for (const hook in HOOKS)
	{
		const code = row.codes[method]?.[hook];
		overviewNode(detail, 'h3', hook + ', ' + HOOKS[hook] + ': ' + (code ? STATES[code.state] : 'empty'));
		overviewNode(detail, 'div', 'codecustom/' + row.base + '_' + row.table + '_' + method + '_' + hook + '.php');
		if (code?.error) overviewNode(detail, 'b', code.error);
		if (code) overviewNode(detail, 'pre', code.code);
	}
}

// THE TITLE, THE FILTERS, THE LEGEND
function overviewShow() {
	const box = document.getElementById('overview');
	box.replaceChildren();
	const codes = OVERVIEW.flatMap(row => Object.values(row.codes)).flatMap(hooks => Object.values(hooks));
	const count = state => codes.filter(code => code.state == state).length;
	overviewNode(box, 'h2', 'Overview: ' + new Set(OVERVIEW.map(row => row.base)).size + ' servers, ' + OVERVIEW.length + ' tables. Fragments: '
		+ count('integrated') + ' integrated, ' + count('waiting') + ' on hold, ' + count('error') + ' with errors');

	const filters = overviewNode(box, 'p');
	const text = overviewNode(filters, 'input');
	text.id = 'overview_text';
	text.placeholder = 'Find a table';
	text.oninput = overviewTable;
	const state = overviewNode(filters, 'select');
	state.id = 'overview_state';
	const choices = {'':'All tables', all:'With a fragment', ...STATES};
	for (const value in choices) overviewNode(state, 'option', choices[value]).value = value;
	state.onchange = overviewTable;

	const legend = overviewNode(box, 'table').insertRow();
	overviewNode(legend, 'td', 'Who can call:');
	overviewNode(legend, 'td', 'visitor (no account)', 'visitor');
	overviewNode(legend, 'td', 'logged-in account', 'citizen');
	overviewNode(legend, 'td', 'account, on its own records', 'owner');
	overviewNode(legend, 'td', 'administrators only', 'admin');
	overviewNode(box, 'p', 'An administrator of the table can do everything. * Visitors only see published records. Click a cell to see its fragments.');
	overviewNode(box, 'table').id = 'overview_table';
	overviewTable();
}

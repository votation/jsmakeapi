// THE CODE BLOCKS WRITTEN BY HAND: three per method, integrated in the API by the generator (see customCode in write_php.js)
// They are kept in project.codes, under the name of their file: codecustom/club_outings_post_B.php
// This is the only part of a project that cannot be generated again. So the page saves it at each key pressed,
// says in red which blocks have never been downloaded, and asks before losing them.

const codeFile = (base, table, method, hook) => `codecustom/${base}_${table}_${method}_${hook}.php`;
const writtenCodes = () => Object.keys(project.codes).filter(file => codeText(file));

// The code without its first line <?php, which the generator removes too
const codeText = file => (project.codes[file] ?? '').replace(/^\s*<\?php[ \t]*\r?\n?/, '').trimEnd();

function setCode(file, text) {
	if (text == codeText(file)) return;
	if (text) project.codes[file] = `<?php\n${text}\n`;
	else delete project.codes[file];
	project.changedCodes.add(file);
	navigator.storage?.persist?.().catch(() => {}); // asks the browser not to clear this storage when the disk is full
	saveProject();
}

// WHAT CAN BE USED IN A BLOCK, by method and place
function codeHelp(row, method, hook) {
	const one = `$${row.table.slice(0, -1)}`;
	const record = T`${one}['...']: the record received`;
	const found = T`$_JSON['${row.table}']: the records found, before they are sent back`;
	const uuid = T`${one}['uuid']: the record asked for`;
	return {
		post: hook == 'C' ? T`$uuid: the new record. ${one}['...']: what was saved` : record,
		put: T`${one}['uuid'] and ${one}['...']: only the fields that change`,
		get: hook == 'C' ? T`$_JSON['${row.table.slice(0, -1)}']: the record, before it is sent back` : uuid,
		my: hook == 'C' ? found : T`$_CITIZEN['uuid']: the account`,
		search: hook == 'C' ? found : T`$_GET['...']: the criteria received`,
		delete: hook == 'C' ? T`${one}['uuid']: the record that has just been deleted` : uuid,
		summary: T`$_JSON['...'] = ...: what you send. Without code, the answer is a 404 refusal`
	}[method];
}

// THE EDITOR OF A METHOD, in the panel opened from the overview
function drawCodeEditor(detail, row, method) {
	node(detail, 'p', T`Write PHP here: it is saved at each key pressed, in this browser only, and placed in the API. To refuse a request: http_reply(400, 'reason'); To read the database: sql_prepared('SELECT ... WHERE uuid=?', $value). The logged-in account: $_CITIZEN['uuid'].`, {className: 'note'});
	for (const hook in HOOKS)
	{
		const file = codeFile(row.base, row.table, method, hook);
		const head = node(detail, 'h3', `${hook}, ${hookText(method, hook)} `);
		const state = node(head, 'span', '', {className: 'code_state'});
		node(detail, 'p', codeHelp(row, method, hook), {className: 'note'});
		// An empty block of the summary shows its examples. They only become a code block once they are changed
		const example = (method == 'summary') ? row.examples[hook] : '';
		const editor = node(detail, 'textarea', '', {value: codeText(file) || example, spellcheck: false, title: file});
		const error = node(detail, 'p', '', {className: 'warning'});
		const holdLabel = node(detail, 'label');
		const hold = node(holdLabel, 'input', '', {type: 'checkbox'});
		holdLabel.append(` ${T`On hold: keep this block, but leave it out of the API`}`);

		const show = () => {
			const code = OVERVIEW.find(other => (other.base == row.base) && (other.table == row.table))?.codes[method]?.[hook];
			state.textContent = code ? T(STATES[code.state]) : (example ? T('example, not active') : T('empty'));
			state.className = `code_state ${code?.state ?? ''}`;
			error.textContent = code?.error ?? '';
			hold.checked = code?.state == 'waiting';
			hold.disabled = !code;
			editor.rows = Math.max(5, Math.min(30, editor.value.split('\n').reduce((rows, line) => rows + Math.ceil((line.length + 1) / 90), 1))); // a long line takes several rows
		};
		editor.oninput = () => {
			const text = editor.value.trimEnd();
			setCode(file, (text == example) ? '' : text);
		};
		editor.onchange = () => { generateProject(); show(); };
		editor.onkeydown = event => insertTab(event, editor);
		hold.onchange = () => {
			editor.value = hold.checked ? `	// ON HOLD\n${editor.value}` : editor.value.replace(/^\s*\/\/ ON HOLD.*\n?/m, '');
			editor.oninput();
			editor.onchange();
		};
		show();
	}
}

// Tab indents the code. Escape, then Tab, goes to the next control
function insertTab(event, editor) {
	if (event.key == 'Escape') editor.dataset.leave = 'yes';
	else if ((event.key != 'Tab') || event.shiftKey || editor.dataset.leave) return delete editor.dataset.leave;
	else { event.preventDefault(); document.execCommand('insertText', false, '\t'); } // the only way that keeps Ctrl+Z working
}

// THE REMINDER, at the top of the page, until the archive is downloaded
function showCodeReminder() {
	const box = byId('code_reminder');
	const count = project.changedCodes.size;
	box.hidden = !count;
	box.replaceChildren();
	if (!count) return;
	node(box, 'b', T`${count} code block(s) not downloaded yet.`);
	box.append(` ${T`This code was written by hand: nothing can generate it again. It is only in this browser, which may clear it one day.`} `);
	node(box, 'button', T('Download the archive'), {onclick: downloadArchive});
}

// Before anything that would erase the project
function mayLoseCodes() {
	const count = project.changedCodes.size;
	return !count || confirm(T`${count} code block(s) have never been downloaded, and nothing can generate them again. Lose them?`);
}

// A BLOCK FOLLOWS ITS TABLE: rename the files when a table or its server is renamed. Returns the number of blocks
const renameCodes = (base, oldTable, newTable) => moveCodes(base, oldTable, base, newTable);

function moveCodes(oldBase, oldTable, base, newTable) {
	const pattern = new RegExp(`^codecustom/${oldBase}_${oldTable}_(search|get|my|post|put|delete|summary)_([ABC])\\.php$`);
	let count = 0;
	for (const file of Object.keys(project.codes))
	{
		const [, method, hook] = file.match(pattern) ?? [];
		if (!method) continue;
		const name = codeFile(base, newTable, method, hook);
		project.codes[name] = project.codes[file];
		delete project.codes[file];
		project.changedCodes.delete(file);
		if (codeText(name)) { project.changedCodes.add(name); count++; }
	}
	return count;
}

function renameServerCodes(from, to) {
	for (const base of [from, to]) // the tables are renamed before or after, depending on the caller
		for (const table of project.bases.get(base)?.keys() ?? []) moveCodes(from, table, to, table);
}

// The blocks of a table that has been deleted are kept, in case it was a mistake
function showLostCodes() {
	const known = new Set(OVERVIEW.flatMap(row => Object.keys(METHODS).filter(method => row.access[method]).flatMap(method => Object.keys(HOOKS).map(hook => codeFile(row.base, row.table, method, hook)))));
	const lost = writtenCodes().filter(file => !known.has(file));
	if (!lost.length) return;
	message(T`These code blocks belong to no method any more. They are kept in the archive: ${lost.join(', ')}`);
	node(byId('messages'), 'button', T('Delete these blocks'), {onclick: () => {
		if (!confirm(T`Delete ${lost.length} code block(s)? This cannot be undone.`)) return;
		for (const file of lost) { delete project.codes[file]; project.changedCodes.delete(file); }
		saveProject();
		runGenerator();
	}});
}

// From the diagram: the methods of a table, with their blocks
function openCodes(table) {
	showTab('generate');
	runGenerator();
	const search = document.getElementById('overview_text');
	if (!search) return; // the settings have a mistake, shown by runGenerator()
	search.value = `${table.base} ${table.name} `;
	overviewTable();
	byId('overview').scrollIntoView();
}

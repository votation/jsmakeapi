// CHANGE AN EXISTING DATABASE, under the diagram: choose its structure today, answer the questions, read the SQL
// The comparison is made by sql_change.js. Nothing is sent and nothing is run: this page only writes a file.

const change = {base: '', tables: null, warnings: [], answers: null};

// The chosen file: the structure of one database, exported by phpMyAdmin or mysqldump. Its name there can be another one
async function openChange(file) {
	const {bases, warnings} = readSql([{name: file.name, text: await file.text()}]);
	const wanted = designerTables();
	const shared = tables => [...tables.keys()].filter(name => wanted.has(name)).length;
	const tables = bases.get(designer.base) ?? [...bases.values()].sort((one, other) => shared(other) - shared(one))[0];
	if (!tables?.size) return alert(T('No table in this file.'));
	Object.assign(change, {base: designer.base, tables, warnings, answers: {renames: {}, accepted: new Set(), values: {}}});
	drawChange();
}

// Called after each change of the drawing too: the SQL always follows it
function drawChange() {
	const box = byId('change');
	const isOpen = change.tables && (change.base == designer.base);
	byId('change_result').replaceChildren();
	if (!isOpen) return;
	box.hidden = false;
	const result = byId('change_result');
	const {changes, questions, sql} = changeDatabase(change.tables, designerTables(), change.answers);
	for (const warning of change.warnings) node(result, 'p', translateWarning(warning), {className: 'warning'});
	if (!changes.length) return node(result, 'p', T('This database already has the structure drawn here.'), {className: 'success'});

	if (questions.length) node(result, 'h3', T('Your answers'));
	for (const {id, text, choices, value} of questions)
	{
		const line = node(result, 'label', `${text} `, {className: 'answer'});
		const input = node(line, choices ? 'select' : 'input', '', {value});
		if (choices) for (const name of choices) input.append(new Option(name ? T`Yes, it is now ${name}` : T('No'), name, false, name == value));
		input.dataset.id = id;
		input.onchange = () => { change.answers[choices ? 'renames' : 'values'][id] = input.value; drawChange(); };
	}

	node(result, 'h3', T('What changes'));
	const list = node(result, 'ul');
	const marks = {safe: T('No risk'), check: T('Checked first'), danger: T('Data at risk')};
	for (const level of ['danger', 'check', 'safe'])
		for (const {text, id} of changes.filter(change => change.level == level))
		{
			const line = node(list, 'li');
			node(line, 'b', marks[level], {className: `level ${level}`});
			line.append(` ${text} `);
			if (!id) continue;
			const label = node(line, 'label');
			const accept = node(label, 'input', '', {type: 'checkbox', checked: change.answers.accepted.has(id)});
			label.append(` ${T('I accept to lose these data')}`);
			accept.onchange = () => { change.answers.accepted[accept.checked ? 'add' : 'delete'](id); drawChange(); };
		}

	node(result, 'h3', T('The SQL, to read before running it'));
	if (!sql) return node(result, 'p', T('Nothing to run for now.'), {className: 'note'});
	node(result, 'p', T('Make a copy of the database first. The file starts with controls: if some records do not fit, it stops before changing anything.'), {className: 'note'});
	node(result, 'pre', sql);
	node(result, 'button', T('Download this SQL'), {className: 'main', onclick: () => download(`${designer.base}_change.sql`, new Blob([sql], {type: 'text/plain'}))});
	node(result, 'p', T('Then generate the API again: it must follow the new structure.'), {className: 'note'});
}

byId('designer_change').onclick = () => { byId('change').hidden = !byId('change').hidden; drawChange(); if (!byId('change').hidden) byId('change').scrollIntoView({block: 'nearest'}); };
byId('change_file').onchange = event => {
	const file = event.target.files[0];
	event.target.value = '';
	if (file) openChange(file);
};

// THE STRUCTURE EDITOR: the tables of a database as a diagram, to move, link and edit
// It works on project.bases, the structure read by sql.js. The .sql file is written by sql_write.js.
// In order: the state, the changes, the diagram on the left, the panel of the table on the right, the toolbar.

const designer = {
	base: '', // database shown
	table: '', // table open in the panel
	field: '', // field open in the panel of the table
	allFields: true, // show all the fields, or only the links
	positions: {}, // 'base.table' => [x, y]
	history: [] // the structure before each change, for "Undo"
};

const STANDARD_FIELDS = ['uuid', 'created', 'created_by', 'updated', 'updated_by']; // present in every table

// WHO CAN DO WHAT: the word between brackets at the start of the table comment
const TABLE_MODES = {
	'': 'None: every account reads and adds',
	READONLY: 'READONLY: every account reads, administrators write',
	ADMIN: 'ADMIN: administrators only',
	NODELETE: 'NODELETE: nobody deletes',
	PUBLIC: 'PUBLIC: everyone reads, every account adds',
	PUBLISHED: 'PUBLISHED: visible once “published” is filled',
	PERSONAL: 'PERSONAL: others only see the PUBLIC fields'
};
const FIELD_WORDS = {
	PUBLIC: 'shown to everyone in a PERSONAL table',
	SECRET: 'never sent back',
	READONLY: 'edited only by an administrator',
	PERMANENT: 'never changes once added'
};
const designerTables = () => project.bases.get(designer.base) ?? new Map();
const currentTable = () => designerTables().get(designer.table);
const isLinked = (table, field) => table.foreignKeys.find(key => (key.fields.length == 1) && (key.fields[0] == field));

//========================================================================
// CHANGING THE STRUCTURE
//========================================================================
// Every change goes through here: keep the previous structure, change it, draw again
function edit(change) {
	designer.history.push({sql: allSql(), site: byId('site').value});
	if (designer.history.length > 100) designer.history.shift();
	change();
	structureChanged();
}

function undo() {
	const {sql, site, renamed} = designer.history.pop();
	const before = readSql([{name: 'before', text: sql}]);
	byId('site').value = site;
	if (renamed?.server) renameServerCodes(renamed.to, renamed.from);
	else if (renamed) renameCodes(renamed.base, renamed.to, renamed.from);
	project.bases = before.bases;
	designer.positions = before.positions;
	structureChanged();
}

function structureChanged() {
	project.edited = true;
	forgetResult();
	if (!project.siteFound) updateSiteBases();
	saveProject();
	designerShow();
}

function allSql() {
	return [...project.bases].map(([base, tables]) => writeSql(base, tables, designer.positions)).join('\n');
}

// A table or field name: lowercase without accents, digits and _
function cleanName(text) {
	return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^[_\d]+|_+$/g, '').slice(0, 60);
}

function freeName(names, wanted) {
	let name = wanted;
	for (let number = 2; names.has(name); number++) name = `${wanted}${number}`;
	return name;
}

function newColumn(name, type, comment, nullable = true, value = null) {
	return {name, type, nullable, default: value, comment, extra: ''};
}

function newTable(base, name, columns = [], comment = '') {
	const all = [
		newColumn('uuid', 'char(36)', 'Universal unique identifier', false), ...columns,
		newColumn('updated', 'datetime', 'Date of last update'),
		newColumn('updated_by', 'char(36)', 'Last account that edited the record'),
		newColumn('created', 'datetime', 'Date of creation', false, 'CURRENT_TIMESTAMP'),
		newColumn('created_by', 'char(36)', 'Account that created the record')];
	return {base, name, comment, options: '', columns: new Map(all.map(column => [column.name, column])), primary: ['uuid'], keys: [], foreignKeys: [], checks: []};
}

// The administrators table has one rights field per table: keep it up to date when a table appears, is renamed or disappears
function updateRights(oldName, newName) {
	const rights = designerTables().get('administrators');
	if (!rights) return;
	if (oldName && newName && rights.columns.has(`table_${oldName}`)) {
		renameField(rights, `table_${oldName}`, `table_${newName}`);
		rights.columns.get(`table_${newName}`).comment = `Rights on ${newName}`;
	}
	else if (oldName) removeField(rights, `table_${oldName}`);
	else addField(rights, newColumn(`table_${newName}`, 'int', `Rights on ${newName}`, false, '0'));
}

function addTable() {
	edit(() => {
		const name = freeName(designerTables(), 'records');
		designerTables().set(name, newTable(designer.base, name, [newColumn('title', 'varchar(255)', 'Title', false)]));
		const right = Math.max(0, ...[...document.querySelectorAll('.box')].map(box => box.offsetLeft + box.offsetWidth + 40));
		designer.positions[`${designer.base}.${name}`] = [right, 24]; // to the right of all the others
		updateRights('', name);
		designer.table = name;
		designer.field = '';
	});
	document.querySelector('.box.selected').scrollIntoView({block: 'nearest', inline: 'nearest'});
	byId('table_name').select();
}

// A new database takes from the example what lib/init_api.php and lib/login.php expect: accounts, rights and logs
function addBase() {
	const name = cleanName(prompt(T('Name of the new server:')) ?? '');
	if (!name) return;
	if (project.bases.has(name)) return alert(T`The server ${name} already exists.`);
	edit(() => {
		const example = readSql([{name: 'club', text: EXAMPLE_SQL.replaceAll('club.', `${name}.`).replace(/DATABASE( IF EXISTS)? club/g, `DATABASE$1 ${name}`)}]).bases.get(name);
		const tables = new Map(['citizens', 'administrators', ...HIDDEN_TABLES].map(table => [table, example.get(table)]));
		project.bases.set(name, tables);
		for (const field of ['table_categories', 'table_outings']) removeField(tables.get('administrators'), field);
		Object.assign(designer, {base: name, table: '', field: ''});
	});
}

function renameTable(table, name) {
	const tables = designerTables();
	const order = [...tables.values()];
	updateRights(table.name, name);
	for (const other of order)
		for (const key of other.foreignKeys)
			if ((key.base == table.base) && (key.table == table.name)) key.table = name;
	updateExternalLinks(`${table.base}.${table.name}`, `${table.base}.${name}`);
	designer.positions[`${table.base}.${name}`] = designer.positions[`${table.base}.${table.name}`];
	delete designer.positions[`${table.base}.${table.name}`];
	designer.history.at(-1).renamed = {base: table.base, from: table.name, to: name};
	if (renameCodes(table.base, table.name, name)) alert(T`The code blocks of this table follow its new name. In their text, change the names yourself: $${table.name.slice(0, -1)} is now $${name.slice(0, -1)}.`);
	table.name = name;
	tables.clear();
	for (const other of order) tables.set(other.name, other);
	designer.table = name;
}

function removeTable(table) {
	const tables = designerTables();
	tables.delete(table.name);
	updateRights(table.name, '');
	updateExternalLinks(`${table.base}.${table.name}`, '');
	for (const other of tables.values()) other.foreignKeys = other.foreignKeys.filter(key => (key.base != table.base) || (key.table != table.name));
	delete designer.positions[`${table.base}.${table.name}`];
	designer.table = '';
}

// Place a new field before updated, created...
function addField(table, column) {
	const columns = [...table.columns.values()];
	const last = columns.findIndex(other => STANDARD_FIELDS.slice(1).includes(other.name));
	columns.splice(last < 0 ? columns.length : last, 0, column);
	table.columns = new Map(columns.map(other => [other.name, other]));
}

function renameField(table, oldName, name) {
	updateExternalLinks(`${table.base}.${table.name}.${oldName}`, `${table.base}.${table.name}.${name}`);
	const rename = field => field == oldName ? name : field;
	const inText = text => text.replaceAll(`\`${oldName}\``, `\`${name}\``);
	table.columns = new Map([...table.columns.values()].map(column => { column.name = rename(column.name); return [column.name, column]; }));
	table.primary = table.primary.map(rename);
	table.checks = table.checks.map(inText);
	for (const key of table.keys) key.fields = key.fields.map(field => rename(inText(field)));
	for (const key of table.foreignKeys) key.fields = key.fields.map(rename);
	for (const other of designerTables().values())
		for (const key of other.foreignKeys)
			if ((key.base == table.base) && (key.table == table.name)) key.targets = key.targets.map(rename);
}

function removeField(table, name) {
	updateExternalLinks(`${table.base}.${table.name}.${name}`, '');
	table.columns.delete(name);
	table.primary = table.primary.filter(field => field != name);
	table.checks = table.checks.filter(check => !check.includes(`\`${name}\``));
	table.keys = table.keys.filter(key => !key.fields.some(field => field.replaceAll('`', '') == name));
	table.foreignKeys = table.foreignKeys.filter(key => !key.fields.includes(name));
	for (const other of designerTables().values())
		other.foreignKeys = other.foreignKeys.filter(key => (key.base != table.base) || (key.table != table.name) || !key.targets.includes(name));
}

function moveField(table, name, step) {
	const columns = [...table.columns.values()];
	const from = columns.findIndex(column => column.name == name);
	const to = from + step;
	if ((to < 0) || (to >= columns.length)) return;
	columns.splice(to, 0, ...columns.splice(from, 1));
	table.columns = new Map(columns.map(column => [column.name, column]));
}

// Link a table to another: a category_uuid field that points to a record of categories
function linkTables(from, to) {
	const name = freeName(from.columns, `${to.name.slice(0, -1)}_uuid`);
	addField(from, newColumn(name, 'char(36)', `Link to ${to.name}`));
	setLink(from, name, to.name);
	Object.assign(designer, {table: from.name, field: name});
}

function setLink(table, field, target) {
	const actions = isLinked(table, field)?.actions ?? ''; // the choice made for deletion stays when the table changes
	table.foreignKeys = table.foreignKeys.filter(key => !key.fields.includes(field));
	if (!target) return;
	table.columns.get(field).type = 'char(36)';
	table.foreignKeys.push({fields: [field], base: table.base, table: target, targets: ['uuid'], actions});
}

// What MySQL does with this record when the one it points to is deleted: 'CASCADE', 'SET NULL', or '' = it refuses
const readDeletion = key => key.actions.match(/ON\s+DELETE\s+(CASCADE|SET\s+NULL)/i)?.[1].toUpperCase().replace(/\s+/, ' ') ?? '';

function setDeletion(column, key, rule) {
	const others = key.actions.replace(/ON\s+DELETE\s+(CASCADE|RESTRICT|NO\s+ACTION|SET\s+(NULL|DEFAULT))/i, '').trim();
	key.actions = [rule && `ON DELETE ${rule}`, others].filter(Boolean).join(' ');
	if (rule == 'SET NULL') column.nullable = true; // the field must be allowed to be empty
}

// The words and the text of a comment: "[PUBLIC|MULTILNG] Name"
function readComment(comment) {
	if (!comment.startsWith('[')) return {words: [], text: comment};
	const {words, text} = splitComment(comment);
	return {words: words.split('|').filter(Boolean), text};
}

function writeComment(words, text) {
	return (words.length ? `[${words.join('|')}] ` : '') + text;
}

// Read a type written by hand. Returns '' if it is not a MySQL type
function checkType(text) {
	const known = /^(tinyint|smallint|mediumint|int|bigint|decimal|float|double|bit|char|varchar|tinytext|text|mediumtext|longtext|binary|varbinary|tinyblob|blob|mediumblob|longblob|date|datetime|timestamp|time|year|enum|set|json)\b/;
	try {
		const reader = new SqlReader(sqlTokens(text));
		const type = sqlType(reader);
		return reader.end && known.test(type) && !(/^(varchar|varbinary|enum|set)$/.test(type)) ? type : '';
	}
	catch { return ''; }
}

// The limits of a number or a date, written in a CHECK constraint: returns [minimum, maximum], '' when there is none
function readLimits(table, field) {
	const find = sign => table.checks.map(check => readCheck(field, check).limits?.match(new RegExp(` ${sign} (-?\\(?[\\d.]+\\)?|'[^']+')\\)`))?.[1]).find(Boolean)?.replace(/[()']/g, '') ?? '';
	return [find('>='), find('<=')];
}

function setLimits(table, field, [minimum, maximum]) {
	const name = `\`${field}\``;
	const written = limit => isNaN(limit) ? `_utf8mb4'${limit}'` : Number(limit);
	const parts = [...(minimum === '' ? [] : [`(${name} >= ${written(minimum)})`]), ...(maximum === '' ? [] : [`(${name} <= ${written(maximum)})`])];
	table.checks = table.checks.filter(check => !check.includes(name));
	if (parts.length) table.checks.push(parts.length > 1 ? `(${parts.join(' and ')})` : parts[0]);
}

// The regular expression of a text, written in a CHECK constraint too. '' when there is none
function readPattern(table, field) {
	return table.checks.map(check => readCheck(field, check).pattern).find(Boolean) ?? '';
}

function setPattern(table, field, pattern, exactCase = false) {
	table.checks = table.checks.filter(check => !readCheck(field, check).pattern);
	if (pattern) table.checks.push(`regexp_like(\`${field}\`,_utf8mb4${sqlQuote(pattern)}${exactCase ? ",_utf8mb4'c'" : ''})`);
}

//========================================================================
// THE DIAGRAM
//========================================================================
function drawSchema() {
	const board = byId('board');
	const paper = byId('paper');
	paper.replaceChildren();
	const tables = [...designerTables().values()].filter(table => !HIDDEN_TABLES.includes(table.name));
	const boxes = new Map();
	for (const table of tables) boxes.set(table.name, drawTable(paper, table));
	if (!tables.length) node(paper, 'p', T('No table yet. Create one, or open .sql files.'), {className: 'note'});

	// A table without a known place: tidy up everything
	if (tables.some(table => !designer.positions[`${table.base}.${table.name}`])) arrange(tables, boxes);
	for (const table of tables) placeBox(boxes.get(table.name), designer.positions[`${table.base}.${table.name}`]);
	drawLinks(tables, boxes);
	board.classList.toggle('one', Boolean(designer.table));
}

function placeBox(box, [x, y]) {
	box.style.left = `${x}px`;
	box.style.top = `${y}px`;
}

// A TABLE: its name, then its fields. Moved by its title
function drawTable(paper, table) {
	const box = node(paper, 'div', '', {className: `box ${table.name == designer.table ? 'selected' : ''}`});
	box.dataset.table = table.name;
	const title = node(box, 'div', '', {className: 'box_title', title: table.comment});
	node(title, 'button', table.name, {className: 'box_name', onclick: () => selectTable(table.name)});
	const link = node(title, 'span', '⟶', {className: 'box_link', title: T('Drag to another table to link them')});
	const {words} = readComment(table.comment);
	if (words.length) node(box, 'div', words.join(' '), {className: 'box_mode'});
	const fields = [...table.columns.values()].filter(column => !STANDARD_FIELDS.includes(column.name));
	const shown = designer.allFields ? fields : fields.filter(column => isLinked(table, column.name));
	for (const column of shown)
	{
		const line = node(box, 'button', '', {className: `box_field ${isLinked(table, column.name) ? 'linked' : ''}`, onclick: () => selectTable(table.name, column.name)});
		line.dataset.field = column.name;
		node(line, 'span', column.name + (column.nullable ? '' : ' *'));
		node(line, 'span', column.type.replace(/^(enum|set)\(.*/, '$1'), {className: 'box_type'});
	}
	if (shown.length < fields.length) node(box, 'div', T`${fields.length} fields`, {className: 'box_type'});

	title.onpointerdown = event => dragBox(event, box, table);
	link.onpointerdown = event => dragLink(event, box, table);
	return box;
}

function selectTable(name, field = '') {
	Object.assign(designer, {table: name, field});
	designerShow();
}

// MOVE A TABLE with the mouse or a finger
function dragBox(event, box, table) {
	if (event.target.className == 'box_link') return;
	const key = `${table.base}.${table.name}`;
	const [x, y] = designer.positions[key];
	const move = now => {
		if (Math.abs(now.clientX - event.clientX) + Math.abs(now.clientY - event.clientY) < 4) return; // simple clic
		designer.positions[key] = [Math.max(0, Math.round(x + now.clientX - event.clientX)), Math.max(0, Math.round(y + now.clientY - event.clientY))];
		placeBox(box, designer.positions[key]);
		redrawLinks();
	};
	followPointer(move, saveProject);
}

// DRAG A LINK from one table to another
function dragLink(event, box, table) {
	event.preventDefault();
	const line = svgNode(byId('links'), 'path', {class: 'link drawing'});
	const paper = byId('paper');
	const start = [box.offsetLeft + box.offsetWidth, box.offsetTop + 14];
	const move = now => {
		const corner = paper.getBoundingClientRect();
		line.setAttribute('d', `M${start.join(' ')} L${now.clientX - corner.left} ${now.clientY - corner.top}`);
	};
	followPointer(move, now => {
		line.remove();
		const target = document.elementFromPoint(now.clientX, now.clientY)?.closest('.box')?.dataset.table;
		if (target) edit(() => linkTables(table, designerTables().get(target)));
	});
}

function followPointer(move, end) {
	const stop = event => {
		removeEventListener('pointermove', move);
		removeEventListener('pointerup', stop);
		end(event);
	};
	addEventListener('pointermove', move);
	addEventListener('pointerup', stop);
}

function svgNode(parent, tag, attributes) {
	const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
	for (const name in attributes) element.setAttribute(name, attributes[name]);
	parent.append(element);
	return element;
}

// The area where links are drawn, as large as its boxes
function drawingArea(boxes) {
	const paper = byId('paper');
	const svg = svgNode(paper, 'svg', {id: 'links'});
	let width = 0, height = 0;
	for (const box of boxes.values())
	{
		width = Math.max(width, box.offsetLeft + box.offsetWidth + 80);
		height = Math.max(height, box.offsetTop + box.offsetHeight + 80);
	}
	paper.style.width = `${width}px`;
	paper.style.height = `${height}px`;
	svg.setAttribute('width', width);
	svg.setAttribute('height', height);
	return svg;
}

// THE LINKS: from the field to the title of the table it points to
function drawLinks(tables, boxes) {
	const svg = drawingArea(boxes);
	for (const table of tables)
		for (const key of table.foreignKeys)
		{
			const from = boxes.get(table.name), to = boxes.get(key.table);
			if (!to) continue;
			const line = [...from.querySelectorAll('.box_field')].find(field => field.dataset.field == key.fields[0]);
			const near = [table.name, key.table].includes(designer.table);
			drawLink(svg, from, line, to, null, near, `${table.name}.${key.fields.join(', ')} points to ${key.table}`);
		}
}

// One link between two boxes, at the height of a line of each one (null = its title)
function drawLink(svg, from, fromLine, to, toLine, near, title) {
	const heightOf = (box, line) => box.offsetTop + (line ? line.offsetTop + line.offsetHeight / 2 : 14);
	const y1 = heightOf(from, fromLine), y2 = heightOf(to, toLine);
	// Leave and arrive by the closest side
	const right = to.offsetLeft + to.offsetWidth / 2 > from.offsetLeft + from.offsetWidth / 2;
	const same = Math.abs(to.offsetLeft - from.offsetLeft) < from.offsetWidth + 20; // one below the other: go round by the right
	const x1 = from.offsetLeft + ((right || same) ? from.offsetWidth : 0);
	const x2 = to.offsetLeft + ((right && !same) ? 0 : to.offsetWidth);
	const bend = Math.max(40, Math.abs(x2 - x1) / 2);
	const path = svgNode(svg, 'path', {class: `link ${near ? 'near' : ''}`, d: `M${x1} ${y1} C${x1 + ((right || same) ? bend : -bend)} ${y1} ${x2 + ((right && !same) ? -bend : bend)} ${y2} ${x2} ${y2}`});
	svgNode(path, 'title', {}).textContent = title;
	svgNode(svg, 'circle', {class: `end ${near ? 'near' : ''}`, cx: x2, cy: y2, r: 4});
}

function redrawLinks() {
	byId('links').remove();
	const boxes = new Map([...document.querySelectorAll('.box')].map(box => [box.dataset.table, box]));
	drawLinks([...boxes.keys()].map(name => designerTables().get(name)), boxes);
}

// TIDY UP: a table to the right of those it points to, column by column
function arrange(tables, boxes) {
	const depths = new Map();
	const depth = (name, seen = []) => {
		if (depths.has(name)) return depths.get(name);
		if (seen.includes(name)) return 0; // liens en boucle
		const targets = (designerTables().get(name)?.foreignKeys ?? []).map(key => key.table).filter(target => boxes.has(target) && (target != name));
		const value = targets.length ? 1 + Math.max(...targets.map(target => depth(target, [...seen, name]))) : 0;
		if (!seen.length) depths.set(name, value);
		return value;
	};
	const total = tables.reduce((sum, table) => sum + boxes.get(table.name).offsetHeight + 24, 0);
	const tallest = Math.max(600, Math.sqrt(total * 260)); // about as tall as it is wide
	let x = 24, y = 24, last = 0;
	for (const table of [...tables].sort((a, b) => depth(a.name) - depth(b.name)))
	{
		const size = boxes.get(table.name).offsetHeight;
		if ((y > 24) && ((depth(table.name) != last) || (y + size > tallest))) { x += 300; y = 24; }
		last = depth(table.name);
		designer.positions[`${table.base}.${table.name}`] = [x, y];
		y += size + 24;
	}
}

//========================================================================
// THE PANEL OF THE SELECTED TABLE
//========================================================================
// One line of the form. save(value) is called when the value changes
function formLine(parent, title, tag, properties, save) {
	const label = node(parent, 'label', '', {className: 'line'});
	node(label, 'span', T(title));
	const input = node(label, tag, '', properties);
	input.onchange = () => edit(() => save(input.type == 'checkbox' ? input.checked : input.value));
	return input;
}

function formChoice(parent, title, choices, value, save) {
	const select = formLine(parent, title, 'select', {}, save);
	for (const choice in choices) select.append(new Option(choices[choice], choice, false, choice == value));
	return select;
}

function drawPanel() {
	const panel = byId('panel');
	panel.replaceChildren();
	const table = currentTable();
	if (!table) return node(panel, 'p', T('Click a table to edit it. Drag the arrow ⟶ from one table to another to link them.'), {className: 'note'});

	const {words, text} = readComment(table.comment);
	formLine(panel, 'Name, plural', 'input', {id: 'table_name', value: table.name}, value => {
		const name = cleanName(value);
		if (name && !designerTables().has(name)) renameTable(table, name);
	});
	node(panel, 'p', T`A single record is called “${table.name.slice(0, -1)}” in the API.`, {className: 'note'});
	formChoice(panel, 'Rights', Object.fromEntries(Object.entries(TABLE_MODES).map(([word, text]) => [word, T(text)])), words[0] ?? '', value => { table.comment = writeComment(value ? [value] : [], text); });
	formLine(panel, 'Description', 'input', {value: text}, value => { table.comment = writeComment(words, value); });
	if ((words[0] == 'PUBLISHED') && !table.columns.has('published'))
		node(panel, 'button', T('Add the published field'), {onclick: () => edit(() => addField(table, newColumn('published', 'datetime', 'Date of publication')))});

	if (!HIDDEN_TABLES.includes(table.name)) node(node(panel, 'p'), 'button', T('Write the code of its methods'), {id: 'open_codes', onclick: () => openCodes(table)});

	node(panel, 'h3', T('Fields'));
	for (const column of table.columns.values())
	{
		if (STANDARD_FIELDS.includes(column.name)) continue;
		const open = column.name == designer.field;
		const line = node(panel, 'button', `${column.name}${column.nullable ? '' : ' *'}`, {className: `field ${open ? 'open' : ''}`, onclick: () => selectTable(table.name, open ? '' : column.name)});
		node(line, 'span', (isLinked(table, column.name)?.table ?? externalLink(table, column.name)) || column.type.replace(/^(enum|set)\(.*/, '$1'), {className: 'box_type'});
		if (open) drawField(panel, table, column);
	}
	node(panel, 'p', T('* required. The fields uuid, created, created_by, updated and updated_by are in every table.'), {className: 'note'});
	const buttons = node(panel, 'p');
	node(buttons, 'button', T('Add a field'), {id: 'add_field', onclick: () => {
		edit(() => { designer.field = freeName(table.columns, 'field'); addField(table, newColumn(designer.field, 'varchar(255)', '')); });
		byId('field_name').select();
	}});
	node(buttons, 'button', T('Delete the table'), {className: 'danger', onclick: () => edit(() => removeTable(table))});
}

// THE DETAILS OF A FIELD
function drawField(panel, table, column) {
	const box = node(panel, 'div', '', {className: 'field_detail'});
	const {words, text} = readComment(column.comment);
	formLine(box, 'Name', 'input', {id: 'field_name', value: column.name}, value => {
		const name = cleanName(value);
		if (!name || table.columns.has(name)) return;
		renameField(table, column.name, name);
		designer.field = name;
	});
	drawKind(box, table, column); // see fields.js
	formLine(box, 'MySQL type', 'input', {id: 'field_type', value: column.type, spellcheck: false}, value => {
		const type = checkType(value);
		if (type) changeType(table, column, type);
		else alert(T`“${value}” is not a known MySQL type. Examples: varchar(80), decimal(8,2), enum('YES','NO')`);
	});
	if (column.type == 'char(36)')
	{
		const targets = [...designerTables().keys()].filter(name => !HIDDEN_TABLES.includes(name));
		// Then the tables of the other servers, as server.table
		for (const [base, tables] of project.bases)
			if (base != table.base) targets.push(...[...tables.keys()].filter(name => !HIDDEN_TABLES.includes(name)).map(name => `${base}.${name}`));
		const current = isLinked(table, column.name)?.table ?? externalLink(table, column.name);
		formChoice(box, 'Points to a record of', {'': T('no table'), ...Object.fromEntries(targets.map(name => [name, name]))}, current, target => {
			setLink(table, column.name, target.includes('.') ? '' : target);
			setExternalLink(table, column.name, target.includes('.') ? target : '');
		});
		drawDeletion(box, table, column);
	}
	if (/^(\w*int|decimal|float|double)/.test(column.type) && (column.type != 'tinyint(1)'))
	{
		const limits = readLimits(table, column.name);
		['Minimum', 'Maximum'].forEach((title, i) => formLine(box, title, 'input', {type: 'number', step: 'any', value: limits[i]}, value => {
			limits[i] = value;
			setLimits(table, column.name, limits);
		}));
	}
	if (/^(var)?char|text$/.test(column.type) && (column.type != 'char(36)') && !words.some(isKindWord))
	{
		const pattern = readPattern(table, column.name);
		formLine(box, 'Regular expression', 'input', {id: 'field_pattern', value: pattern, placeholder: T('none'), spellcheck: false}, value => {
			try { new RegExp(value, 'u'); }
			catch { return alert(T`“${value}” is not a valid regular expression.`); }
			setPattern(table, column.name, value);
		});
	}
	formLine(box, 'Required', 'input', {type: 'checkbox', checked: !column.nullable}, value => {
		column.nullable = !value;
		const key = isLinked(table, column.name);
		if (value && key && (readDeletion(key) == 'SET NULL')) setDeletion(column, key, ''); // a required field cannot be emptied
	});
	formLine(box, 'Default value', 'input', {value: column.default ?? '', placeholder: T('none')}, value => { column.default = value === '' ? null : value; });
	formLine(box, 'Description', 'input', {value: text}, value => { column.comment = writeComment(words, value); });
	for (const word in FIELD_WORDS)
	{
		const input = formLine(box, word, 'input', {type: 'checkbox', checked: words.includes(word)}, value => {
			column.comment = writeComment(value ? [...words, word] : words.filter(other => other != word), text);
		});
		node(input.parentNode, 'small', T(FIELD_WORDS[word]));
	}
	const buttons = node(box, 'p');
	node(buttons, 'button', '↑', {title: T('Move up'), onclick: () => edit(() => moveField(table, column.name, -1))});
	node(buttons, 'button', '↓', {title: T('Move down'), onclick: () => edit(() => moveField(table, column.name, 1))});
	node(buttons, 'button', T('Delete the field'), {className: 'danger', onclick: () => edit(() => removeField(table, column.name))});
}

// WHEN THE RECORD IT POINTS TO IS DELETED: MySQL applies this choice by itself, in the same request
function drawDeletion(box, table, column) {
	const key = isLinked(table, column.name);
	if (!key)
	{
		if (externalLink(table, column.name)) node(box, 'p', T('That record is on another server: MySQL cannot check whether it is deleted later.'), {className: 'note'});
		return;
	}
	const rule = readDeletion(key);
	formChoice(box, 'If that record is deleted', {
		'': T('refuse'),
		'CASCADE': T('delete this one too'),
		'SET NULL': T('empty this field')
	}, rule, chosen => setDeletion(column, key, chosen));
	if (rule != 'CASCADE') return;
	node(box, 'p', T`MySQL deletes these records by itself, whoever owns them, without running their code blocks. To prevent it in some cases, write the check in block B of the Delete method of ${key.table}.`, {className: 'note'});
	if (readComment(table.comment).words.includes('NODELETE'))
		node(box, 'p', T('Careful: NODELETE does not protect them from this deletion.'), {className: 'warning'});
	// Deleting stops further on: a third table refuses to lose the records of this one
	const blocking = [...project.bases.values()].flatMap(base => [...base.values()]).filter(other => (other != table) && other.foreignKeys.some(link => (link.base == table.base) && (link.table == table.name) && !readDeletion(link)));
	if (blocking.length)
		node(box, 'p', T`Careful: ${blocking.map(other => other.name).join(', ')} may prevent this deletion. Its records point to ${table.name}, with the choice “refuse”.`, {className: 'warning'});
}

function changeType(table, column, type) {
	if (!type || (type == column.type)) return;
	const isText = text => /^(var)?char|text$/.test(text) && (text != 'char(36)');
	// A date cannot keep the default value of a number, nor its limits
	if ((typeFamily(type) != typeFamily(column.type)) && !(isText(type) && isText(column.type))) forgetRules(table, column);
	column.type = type;
}

//========================================================================
// THE TOOLBAR
//========================================================================
function designerShow() {
	const bases = [...project.bases.keys()];
	const all = (designer.base == ALL_SERVERS) || ((designer.base == '') && (bases.length > 1));
	if (all) designer.base = ALL_SERVERS;
	else if (!bases.includes(designer.base)) designer.base = bases[0] ?? '';
	if (!currentTable()) designer.table = '';

	const select = byId('designer_base');
	select.replaceChildren(new Option(T('All servers'), ALL_SERVERS, false, all), ...bases.map(base => new Option(base, base, false, base == designer.base)));
	byId('designer_undo').disabled = !designer.history.length;
	for (const id of ['designer_table', 'designer_arrange', 'designer_save', 'designer_change']) byId(id).disabled = all || !designer.base;
	byId('designer_fields').checked = designer.allFields;
	if (all || (change.base != designer.base)) byId('change').hidden = true;
	if (all) { drawServerPanel(); drawServers(); return; }
	drawPanel();
	drawSchema();
	drawChange();
}

// After new files are opened
function designerOpen(positions) {
	Object.assign(designer, {base: '', table: '', field: '', positions, history: []});
	change.tables = null;
	const largest = Math.max(0, ...[...project.bases.values()].map(tables => tables.size));
	designer.allFields = largest <= 14; // a large diagram is easier to read with only the links
}

byId('designer_base').onchange = event => { Object.assign(designer, {base: event.target.value, table: '', field: ''}); designerShow(); };
byId('designer_new_base').onclick = addBase;
byId('designer_table').onclick = addTable;
byId('designer_undo').onclick = undo;
byId('designer_fields').onchange = event => { designer.allFields = event.target.checked; designerShow(); };
byId('designer_arrange').onclick = () => {
	for (const name of designerTables().keys()) delete designer.positions[`${designer.base}.${name}`];
	designerShow();
	saveProject();
};
byId('designer_save').onclick = () => download(`${designer.base}.sql`, new Blob([writeSql(designer.base, designerTables(), designer.positions)], {type: 'text/plain'}));

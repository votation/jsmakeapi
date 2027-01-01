// CHANGE A DATABASE THAT ALREADY HOLDS RECORDS: compare its structure today with the drawing, and write the SQL that goes from one to the other
// Nothing is run from here: the SQL is there to be read, then run by its owner. Three rules protect the records:
//	1. what would delete data is left out until it has been accepted, one change at a time;
//	2. the file first counts the records that would not fit, and stops before the first change if there are any;
//	3. a field or a table that has only changed its name keeps its records.

// THE CHANGES. current, wanted: Map table => description, from readSql(). The answers given in the page:
//	renames: {'outings.title': 'name'}, old name => new one, '' = not renamed. Without an answer, a comment that is the same and has no double means a new name
//	accepted: Set of the changes that delete data. values: {'outings.color': 'blue'}, for the records that have nothing in a required field
// Returns {changes, questions, sql}. A change: {level: 'safe', 'check' or 'danger', id, text}. A question: {id, text, choices or value}
function changeDatabase(current, wanted, {renames = {}, accepted = new Set(), values = {}} = {}) {
	const changes = [], questions = [], controls = [];
	// The statements, in the order in which they can run: a linked or checked field cannot be changed before its constraint is removed
	const steps = {unlink: [], uncheck: [], rename: [], create: [], columns: [], keys: [], check: [], removeFields: [], removeTables: [], link: []};
	const tell = (level, text, id = '') => changes.push({level, text, id});
	const quote = name => `\`${name}\``;

	// 1. WHICH TABLE IS WHICH: pairs of the same table, before and after
	const missing = [...current.keys()].filter(name => !wanted.has(name));
	const added = [...wanted.keys()].filter(name => !current.has(name));
	const newTableNames = pairNames(missing, added, '', (from, to) => {
		const before = current.get(from), after = wanted.get(to);
		const shared = [...before.columns.keys()].filter(name => after.columns.has(name) && !STANDARD_FIELDS.includes(name));
		return (before.comment == after.comment) && (shared.length > 0);
	});
	const pairs = [...wanted.values()].map(after => ({after, before: current.get(after.name) ?? current.get([...newTableNames].find(([, to]) => to == after.name)?.[0])}));
	const removedTables = missing.filter(name => !newTableNames.has(name));

	// The name of each thing in the other structure. Old names are the ones to use in the controls, which run before any change
	for (const pair of pairs) if (pair.before) pairColumns(pair);
	const pairOf = name => pairs.find(({before}) => before?.name == name);

	// Ask which missing name has become which new one. likely(from, to): the answer suggested
	function pairNames(missing, added, path, likely) {
		const found = new Map(), free = new Set(added);
		for (const from of missing)
		{
			if (!added.length) break;
			const id = path + from;
			const answer = renames[id] ?? [...free].find(to => likely(from, to)) ?? '';
			if (free.delete(answer)) found.set(from, answer);
			questions.push({id, text: T`${id} is no longer in the drawing. Has it changed its name?`, choices: ['', ...added], value: found.get(from) ?? ''});
		}
		return found;
	}

	function pairColumns(pair) {
		const {before, after} = pair;
		const missing = [...before.columns.keys()].filter(name => !after.columns.has(name));
		const added = [...after.columns.keys()].filter(name => !before.columns.has(name));
		pair.newNames = pairNames(missing, added, `${before.name}.`, (from, to) => {
			if ([...newTableNames].some(([old, name]) => (from == `table_${old}`) && (to == `table_${name}`))) return true; // the rights on a renamed table
			const {comment} = before.columns.get(from);
			const sharing = (columns, names) => names.filter(name => columns.get(name).comment == comment);
			return (comment != '') && (sharing(before.columns, missing).length == 1) && (sharing(after.columns, added).join() == to);
		});
		pair.oldNames = new Map([...pair.newNames].map(([from, to]) => [to, from]));
		pair.removed = missing.filter(name => !pair.newNames.has(name));
		pair.dropped = pair.removed.filter(name => accepted.has(`${before.name}.${name}`));
		pair.kept = pair.removed.filter(name => !pair.dropped.includes(name));
		// A field, after => before. undefined if it is new
		pair.old = name => before.columns.get(pair.oldNames.get(name) ?? name);
		// The text of a check, written today => with the names of tomorrow
		pair.renamed = text => text.replace(/`(\w+)`/g, (all, name) => quote(pair.newNames.get(name) ?? name));
	}

	// 2. THE TABLES
	for (const {before, after} of pairs)
	{
		if (before && (before.name != after.name))
		{
			steps.rename.push(`RENAME TABLE ${quote(before.name)} TO ${quote(after.name)};`);
			tell('safe', T`${before.name}: renamed ${after.name}, with its records`);
		}
		if (before && (before.comment != after.comment))
		{
			steps.columns.push(`ALTER TABLE ${quote(after.name)} COMMENT = ${sqlQuote(after.comment)};`);
			tell('safe', T`${after.name}: new description or rights`);
		}
		if (!before)
		{
			// The same collation as the other tables: MySQL refuses a link between two different ones
			const model = [...current.values()].find(table => collationOf(table));
			const options = collationOf(after) || !model ? after.options : `${after.options} DEFAULT COLLATE=${collationOf(model)}`.trim();
			steps.create.push(sqlTableText({...after, options}, quote(after.name)).trim());
			tell('safe', T`${after.name}: new table`);
		}
	}
	for (const name of removedTables)
	{
		const remove = accepted.has(name);
		if (remove)
		{
			for (const key of current.get(name).foreignKeys) // its links would hold the other tables
				if (key.name) steps.unlink.push(`ALTER TABLE ${quote(name)} DROP FOREIGN KEY ${quote(key.name)};`);
			steps.removeTables.push(`DROP TABLE ${quote(name)};`);
		}
		tell('danger', remove ? T`${name}: table deleted, with all its records` : T`${name}: no longer in the drawing. Kept, with its records`, name);
	}

	// 3. THE FIELDS
	for (const pair of pairs)
	{
		const {before, after} = pair;
		if (!before) continue;
		pair.changedTypes = new Set(); // old names of the fields whose type changes: their links must be removed, then put back
		let previous = '';
		for (const column of after.columns.values())
		{
			const old = pair.old(column.name);
			if (old) changeField(pair, old, column);
			else addField(pair, column, previous);
			previous = column.name;
		}
		for (const name of pair.removed) removeField(pair, before.columns.get(name));
		if (after.primary.join() != before.primary.map(name => pair.newNames.get(name) ?? name).join())
			tell('danger', T`${after.name}: its primary key is different. This is not written here: change it by hand`);
	}

	// The value given to the records that have nothing in a required field
	function askValue(pair, column) {
		const id = `${pair.before.name}.${pair.oldNames.get(column.name) ?? column.name}`;
		const value = values[id] ?? column.default ?? '';
		questions.push({id, text: T`${pair.after.name}.${column.name} is required. Value for the records that have none:`, value, type: column.type});
		return value === '' ? null : value;
	}

	function addField(pair, column, previous) {
		const {after} = pair;
		const place = previous ? ` AFTER ${quote(previous)}` : ' FIRST';
		const add = column => steps.columns.push(`ALTER TABLE ${quote(after.name)} ADD COLUMN ${sqlColumnText({...column, extra: linkedCollation(pair, column)})}${place};`);
		if (column.nullable || (column.default !== null) || /AUTO_INCREMENT|GENERATED| AS \(/i.test(` ${column.extra}`))
		{
			add(column);
			if (column.default !== null) pair.filled = {...pair.filled, [column.name]: sqlDefaultText(column)};
			return tell('safe', T`${after.name}.${column.name}: new field`);
		}
		const value = askValue(pair, column);
		if (!value)
		{
			add({...column, nullable: true});
			return tell('check', T`${after.name}.${column.name}: new field, left optional in MySQL as long as no value is given for the records that already exist. The API will require it for the new ones`);
		}
		const text = sqlDefaultText({type: column.type, default: value});
		pair.filled = {...pair.filled, [column.name]: text};
		// The default value fills the records, then goes away
		add({...column, default: value});
		steps.columns.push(`ALTER TABLE ${quote(after.name)} ALTER COLUMN ${quote(column.name)} DROP DEFAULT;`);
		tell('safe', T`${after.name}.${column.name}: new field, filled with ${text} in the existing records`);
	}

	function changeField(pair, old, column) {
		const {before, after} = pair;
		const name = `${after.name}.${column.name}`, id = `${before.name}.${old.name}`;
		const collation = linkedCollation(pair, column, old);
		const wantedColumn = {...column, extra: collation || column.extra || old.extra};
		const isRenamed = old.name != column.name;
		let isChanged = isRenamed || Boolean(collation && !old.extra.includes(collation)) || (old.comment != column.comment) || (old.default !== column.default);

		if (!sameType(old.type, column.type))
		{
			const problem = typeProblem(old.type, column.type, quote(old.name));
			// Something that is kept, and is no longer in the drawing, may point to this field with the old type
			const holder = [...current.values()].find(table => table.foreignKeys.some(key => (key.table == before.name) && key.targets.includes(old.name)
				&& (removedTables.includes(table.name) ? !accepted.has(table.name) : key.fields.some(field => pairOf(table.name).kept.includes(field)))));
			if (holder || (problem?.unknown && !accepted.has(id)))
			{
				if (holder) tell('danger', T`${name}: type left as it is, because something kept in ${holder.name} points to it, and is no longer in the drawing`);
				else tell('danger', T`${name}: changing ${old.type} into ${column.type} may alter or lose values. Left as it is`, id);
				Object.assign(wantedColumn, {type: old.type, default: old.default, nullable: old.nullable}); // the rest can still change
				isChanged = isRenamed || (old.comment != column.comment);
				if (isChanged) writeField(pair, old, wantedColumn);
				return;
			}
			if (problem?.unknown) tell('danger', T`${name}: ${old.type} becomes ${column.type}, which may alter or lose values`, id);
			else tell(problem ? 'check' : 'safe', T`${name}: ${old.type} becomes ${column.type}`);
			if (problem?.where) control(before, T`${name}: values that do not fit in ${column.type}`, problem.where);
			pair.changedTypes.add(old.name);
			isChanged = true;
		}
		if (isRenamed) tell('safe', T`${after.name}.${old.name}: renamed ${column.name}, with its content`);
		if (old.nullable != column.nullable)
		{
			isChanged = true;
			const value = column.nullable ? null : askValue(pair, column);
			const text = value && sqlDefaultText({type: column.type, default: value});
			if (value)
			{
				steps.columns.push(`UPDATE ${quote(after.name)} SET ${quote(old.name)} = ${text} WHERE ${quote(old.name)} IS NULL;`);
				pair.filled = {...pair.filled, [column.name]: `COALESCE(${quote(old.name)}, ${text})`};
			}
			else if (!column.nullable) control(before, T`${name}: records where it is empty`, `${quote(old.name)} IS NULL`);
			tell(column.nullable || value ? 'safe' : 'check', column.nullable ? T`${name}: no longer required` : T`${name}: now required`);
		}
		else if (isChanged && !isRenamed && sameType(old.type, column.type)) tell('safe', T`${name}: new description, words or default value`);
		if (isChanged) writeField(pair, old, wantedColumn);
	}

	function writeField(pair, old, column) {
		// In MariaDB, the check of a field can be part of its line: written again without it, the field would lose it
		const inside = pair.before.checks.filter(check => (pair.before.checkNames[check]?.column == old.name) && sameChecks(pair.after.checks).includes(sqlCheckText(pair.renamed(check))));
		const text = sqlColumnText(column) + inside.map(check => ` CHECK (${sqlCheckText(pair.renamed(check))})`).join('');
		steps.columns.push(`ALTER TABLE ${quote(pair.after.name)} ${old.name == column.name ? 'MODIFY' : `CHANGE ${quote(old.name)}`} ${text};`);
	}

	function removeField({before, after, dropped}, column) {
		const id = `${before.name}.${column.name}`;
		if (dropped.includes(column.name))
		{
			steps.removeFields.push(`ALTER TABLE ${quote(after.name)} DROP COLUMN ${quote(column.name)};`);
			return tell('danger', T`${id}: field deleted, with its content`, id);
		}
		// A field that the API no longer fills must not be required
		const isRequired = !column.nullable && (column.default === null) && !before.primary.includes(column.name) && !/AUTO_INCREMENT|GENERATED| AS \(/i.test(` ${column.extra}`);
		if (isRequired) steps.columns.push(`ALTER TABLE ${quote(after.name)} MODIFY ${sqlColumnText({...column, nullable: true})};`);
		tell('danger', isRequired ? T`${id}: no longer in the drawing. Kept, with its content, but no longer required` : T`${id}: no longer in the drawing. Kept, with its content`, id);
	}

	// 4. THE CONSTRAINTS: checks, unique values, links
	function sameChecks(checks) { return checks.map(sqlCheckText); }
	// A field of tomorrow, as it can be read today
	function today(pair, name) {
		if (pair.filled?.[name]) return pair.filled[name];
		const old = pair.old(name);
		return old ? quote(old.name) : 'NULL';
	}
	// Count the records that would be refused
	function control(table, text, where) { controls.push({text, sql: `SELECT COUNT(*) FROM ${quote(table.name)} WHERE ${where}`}); }

	// Without its name, a constraint cannot be removed: the names are in an export, not in a file written by hand
	function removeConstraint(step, table, kind, name, text) {
		if (!name) return tell('danger', T`${text}: to be removed, but the file does not give its name. Export the structure from phpMyAdmin or mysqldump, and choose that file`);
		step.push(`ALTER TABLE ${quote(table)} DROP ${kind} ${quote(name)};`);
		tell('safe', T`${text}: removed`);
	}

	for (const pair of pairs)
	{
		const {before, after} = pair;
		if (!before) continue;
		const isKept = text => pair.kept.some(name => text.includes(quote(name)));
		const isRenamed = text => [...pair.newNames.keys()].some(name => text.includes(quote(name)));
		const today_ = text => text.replace(/`(\w+)`/g, (all, name) => after.columns.has(name) ? today(pair, name) : all);

		// Checks. MySQL refuses to rename a checked field: its checks are removed, then written again
		const wantedChecks = sameChecks(after.checks);
		const stay = new Set();
		for (const check of before.checks)
		{
			const text = sqlCheckText(pair.renamed(check));
			const {name = '', column = ''} = before.checkNames[check] ?? {};
			const isSame = wantedChecks.includes(text);
			if (isSame && (!isRenamed(check) || column)) { stay.add(text); continue; }
			if (!isSame && isKept(check)) continue;
			if (column) { if (!pair.removed.includes(column)) writeField(pair, before.columns.get(column), [...after.columns.values()].find(({name}) => pair.old(name)?.name == column)); continue; }
			if (isSame && name) steps.uncheck.push(`ALTER TABLE ${quote(before.name)} DROP CONSTRAINT ${quote(name)};`);
			else removeConstraint(steps.uncheck, before.name, 'CONSTRAINT', name, `${before.name}: CHECK (${sqlCheckText(check)})`);
		}
		for (const text of wantedChecks)
		{
			if (stay.has(text)) continue;
			steps.check.push(`ALTER TABLE ${quote(after.name)} ADD CHECK (${text});`);
			if (sameChecks(before.checks.map(pair.renamed)).includes(text)) continue; // the records already follow it
			tell('check', T`${after.name}: new rule ${text.replaceAll('_utf8mb4', '')}`);
			control(before, T`${after.name}: records that do not follow the rule ${text.replaceAll('_utf8mb4', '')}`, `NOT (${today_(text)})`);
		}

		// Unique values. The other indexes only make MySQL faster: the missing ones are added, none is removed
		const keyText = ({kind, fields}) => `${kind} (${fields.join(', ')})`;
		const oldKeys = before.keys.map(key => ({...key, text: pair.renamed(keyText(key))}));
		for (const key of after.keys)
		{
			if (oldKeys.some(({text}) => text == keyText(key))) continue;
			steps.keys.push(`ALTER TABLE ${quote(after.name)} ADD ${keyText(key)};`);
			if (key.kind != 'UNIQUE KEY') { tell('safe', T`${after.name}: new index ${key.fields.join(', ')}`); continue; }
			tell('check', T`${after.name}: ${key.fields.join(', ')} must now be unique`);
			const fields = key.fields.map(field => today_(field));
			const existing = fields.filter(field => field.startsWith('`'));
			controls.push({text: T`${after.name}: values present several times in ${key.fields.join(', ')}`,
				sql: `SELECT COUNT(*) FROM (SELECT 1 FROM ${quote(before.name)} WHERE ${fields.map(field => `${field} IS NOT NULL`).join(' AND ')}${existing.length ? ` GROUP BY ${existing.join(', ')}` : ''} HAVING COUNT(*) > 1) AS doubles`});
		}
		for (const key of oldKeys)
		{
			if ((key.kind != 'UNIQUE KEY') || after.keys.some(other => keyText(other) == key.text) || pair.kept.some(name => key.fields.includes(quote(name)))) continue;
			const fields = key.fields.filter(field => !pair.dropped.includes(field.replaceAll('`', ''))).map(pair.renamed);
			if (fields.length) steps.keys.push(`ALTER TABLE ${quote(after.name)} ADD KEY (${fields.join(', ')});`); // a link may need this index
			removeConstraint(steps.keys, after.name, 'INDEX', key.name, T`${after.name}: unique value of ${key.fields.join(', ')}`);
		}

		// Links
		const linkText = ({fields, table, targets, actions}) => [fields, table, targets, normalActions(actions)].join(' ');
		const asWanted = key => { // the link, with the names of tomorrow
			const target = pairOf(key.table);
			return {...key, fields: key.fields.map(name => pair.newNames.get(name) ?? name), table: target?.after.name ?? key.table, targets: key.targets.map(name => target?.newNames.get(name) ?? name)};
		};
		const staying = new Set();
		for (const key of before.foreignKeys)
		{
			const text = linkText(asWanted(key));
			const isSame = after.foreignKeys.some(other => linkText(other) == text);
			const typeChanges = key.fields.some(name => pair.changedTypes.has(name)) || key.targets.some(name => pairOf(key.table)?.changedTypes?.has(name) ?? false);
			if (isSame && !typeChanges) { staying.add(text); continue; }
			if (!isSame && key.fields.some(name => pair.kept.includes(name)) && !accepted.has(key.table)) continue;
			const title = `${before.name}.${key.fields.join(', ')} > ${key.table}`;
			if (isSame && key.name) steps.unlink.push(`ALTER TABLE ${quote(before.name)} DROP FOREIGN KEY ${quote(key.name)};`);
			else removeConstraint(steps.unlink, before.name, 'FOREIGN KEY', key.name, T`link ${title}`);
		}
		for (const key of after.foreignKeys)
		{
			if (staying.has(linkText(key))) continue;
			addLink(after, key);
			if (before.foreignKeys.some(other => linkText(asWanted(other)) == linkText(key))) continue;
			const sameTarget = before.foreignKeys.some(other => linkText({...asWanted(other), actions: ''}) == linkText({...key, actions: ''}));
			const title = `${after.name}.${key.fields.join(', ')} > ${key.table}`;
			tell(sameTarget ? 'safe' : 'check', sameTarget ? T`link ${title}: another choice when the record is deleted` : T`link ${title}: new`);
			if (sameTarget) continue;
			const target = pairs.find(({after}) => after.name == key.table)?.before;
			const fields = key.fields.map(name => today(pair, name));
			const filled = fields.map(field => `${field} IS NOT NULL`).join(' AND ');
			const found = target && `EXISTS (SELECT 1 FROM ${quote(target.name)} AS target WHERE ${key.targets.map((name, i) => `target.${quote(name)} = ${fields[i].replace(/`/, `${quote(before.name)}.\``)}`).join(' AND ')})`;
			control(before, T`link ${title}: records that point to nothing`, found ? `${filled} AND NOT ${found}` : filled);
		}
	}
	for (const {before, after} of pairs) if (!before) for (const key of after.foreignKeys) addLink(after, key);
	function addLink(table, key) {
		const list = names => names.map(quote).join(', ');
		const target = key.base == table.base ? quote(key.table) : `${quote(key.base)}.${quote(key.table)}`;
		steps.link.push(`ALTER TABLE ${quote(table.name)} ADD FOREIGN KEY (${list(key.fields)}) REFERENCES ${target} (${list(key.targets)})${key.actions ? ` ${key.actions}` : ''};`);
	}

	// A linked field must have the collation of the field it points to. '' when there is nothing to add
	function linkedCollation(pair, column, old) {
		const key = pair.after.foreignKeys.find(key => key.fields.includes(column.name));
		const target = key && pairs.find(({after}) => after.name == key.table)?.before;
		const wanted = target && collationOf(target, target.columns.get(key.targets[key.fields.indexOf(column.name)]));
		const present = collationOf(pair.before, old);
		return wanted && present && (wanted != present) ? `COLLATE ${wanted}` : '';
	}

	return {changes, questions, sql: changeText(controls, steps)};
}

// WRITE THE FILE
function changeText(controls, steps) {
	const statements = Object.values(steps).flat();
	if (!statements.length) return '';
	const lines = [
		'-- CHANGE THE STRUCTURE OF AN EXISTING DATABASE. Written by jsmakeapi: read it before running it.',
		'-- Make a copy of the database first: phpMyAdmin > Export, or mysqldump. A change of structure cannot be undone.',
		'-- Then open the database and run this file: phpMyAdmin > Import, or: mysql --default-character-set=utf8mb4 -u root -p name_of_the_database < this_file.sql',
		'-- It needs MySQL 8.0.19 or later, or MariaDB 10.5 or later: older versions ignore the controls.',
		'-- If it stops in the middle, correct what the message says, export the structure again and compare it again: only the rest will be written.', '',
		'-- A value that does not fit is an error, never silently shortened',
		"SET SESSION sql_mode = CONCAT(@@sql_mode, ',STRICT_ALL_TABLES');", ''];
	if (controls.length)
	{
		lines.push('-- 1. CONTROLS. Nothing changes here. Each line counts the records that would be refused, and stops the file if there are any',
			'CREATE TEMPORARY TABLE `jsmakeapi_controls` (`problem` text, `records` bigint, CHECK (`records` = 0));');
		for (const {text, sql} of controls)
			lines.push(`-- ${text.replaceAll('\n', ' ')}. To count them: ${sql};`.replace(/[\r\n]+/g, ' '), `INSERT INTO \`jsmakeapi_controls\` VALUES (${sqlQuote(text)}, (${sql}));`);
		lines.push('DROP TEMPORARY TABLE `jsmakeapi_controls`;', '', '-- 2. CHANGES');
	}
	return [...lines, ...statements, ''].join('\n');
}

// Both structures may write the same type differently: MariaDB keeps json in a longtext
function sameType(one, other) {
	const normal = type => type == 'json' ? 'longtext' : type;
	return normal(one) == normal(other);
}

// RESTRICT and NO ACTION are what MySQL does when nothing is written
const normalActions = actions => actions.toUpperCase().replace(/ON (DELETE|UPDATE) (RESTRICT|NO ACTION)/g, '').split(/(?=\bON\b)/).map(text => text.trim()).filter(Boolean).sort().join(' ');

// The collation of a field, or the one of its table. '' if the file does not say
const collationOf = (table, column) => (`${column?.extra ?? ''} ${table.options}`.match(/COLLATE\s*=?\s*(\w+)/i)?.[1] ?? '');

// DO THE VALUES OF A TYPE FIT IN ANOTHER ONE? null = always. {where} = the values that do not. {unknown: true} = MySQL may alter them without saying so
function typeProblem(from, to, field) {
	const integer = type => {
		const bytes = {tinyint: 1, smallint: 2, mediumint: 3, int: 4, bigint: 8}[type.match(/^\w+/)[0]];
		if (!bytes) return null;
		const all = 2n ** BigInt(8 * bytes);
		return type.includes('unsigned') ? [0n, all - 1n] : [-all / 2n, all / 2n - 1n];
	};
	const decimal = type => type.match(/^decimal\((\d+),(\d+)\)$/)?.slice(1).map(Number);
	const letters = type => Number(type.match(/^(?:var)?char\((\d+)\)$/)?.[1]);
	const bytes = type => ({tinytext: 255, text: 65535, mediumtext: 16777215, longtext: 4294967295}[type]);
	const choices = type => type.startsWith('enum(') ? type.slice(5, -1) : '';
	const list = text => text.match(/'(?:''|[^'])*'/g) ?? [];
	const isText = type => Boolean(letters(type) || bytes(type));
	const isNumber = type => Boolean(integer(type) || decimal(type) || /^(float|double)$/.test(type));
	const either = (...wheres) => ({where: wheres.join(' OR ')});

	if (letters(to)) return letters(from) <= letters(to) ? null : either(`CHAR_LENGTH(${field}) > ${letters(to)}`);
	if (bytes(to)) return (bytes(from) ?? letters(from) * 4) <= bytes(to) || (!isText(from) && bytes(to) > 255) ? null : either(`LENGTH(${field}) > ${bytes(to)}`);
	if (choices(to) && (isText(from) || choices(from)))
		return choices(from) && list(choices(from)).every(value => list(choices(to)).includes(value)) ? null : either(`${field} NOT IN (${choices(to)})`);
	if (integer(to))
	{
		const [low, high] = integer(to);
		const outside = `${field} NOT BETWEEN ${low} AND ${high}`;
		if (integer(from)) return (integer(from)[0] >= low) && (integer(from)[1] <= high) ? null : either(outside);
		if (isNumber(from)) return either(`${field} <> ROUND(${field})`, outside);
		if (isText(from)) return either(`${field} NOT REGEXP '^-?[0-9]{1,18}$'`, outside);
	}
	if (decimal(to))
	{
		const [size, decimals] = decimal(to);
		const room = size - decimals;
		if (decimal(from)) { const [oldSize, oldDecimals] = decimal(from); if ((oldDecimals <= decimals) && (oldSize - oldDecimals <= room)) return null; }
		if (integer(from) && (String(integer(from)[1]).length <= room)) return null;
		if (isNumber(from)) return either(`${field} <> CAST(${field} AS DECIMAL(${size},${decimals}))`);
		if (isText(from)) return either(`${field} NOT REGEXP '^-?[0-9]{1,${room}}([.][0-9]{1,${decimals || 1}})?$'`, ...(decimals ? [] : [`${field} LIKE '%.%'`]));
	}
	if ((to == 'double') && (integer(from) || decimal(from) || (from == 'float'))) return null;
	if (/^datetime/.test(to) && (from == 'date')) return null;
	if ((to == 'date') && /^(datetime|timestamp)/.test(from)) return either(`TIME(${field}) <> '00:00:00'`);
	if (isText(from) && /^(date|datetime)$/.test(to)) return either(`${field} NOT REGEXP '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])${to == 'date' ? '' : '( ([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9])?'}$'`);
	return {unknown: true};
}

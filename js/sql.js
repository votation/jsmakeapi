// READ THE STRUCTURE OF THE DATABASES IN .sql FILES, WITHOUT MYSQL
// readSql() returns the same description as MySQL 8: types, default values, comments, foreign keys and CHECK constraints.
// A table: {base, name, comment, options, columns: Map, primary: [fields], keys: [{kind, name, fields}], foreignKeys, checks: [texts]}
// A foreign key and checkNames (text of a check => name) also keep the names given by MySQL: sql_change.js needs them to remove a constraint.
// A column: {name, type, nullable, default, comment, extra}. sql_write.js goes the other way.
// The records (INSERT) are skipped. This file sends nothing and writes nothing: it turns a text into an object.

// SPLIT THE TEXT into words, names between `backquotes`, strings, numbers and signs. Comments disappear.
function sqlTokens(text) {
	text = text.replace(/\/\*!\d*([\s\S]*?)\*\//g, ' $1 '); // /*!40101 ... */: MySQL runs what is inside
	const pattern = /(?<skip>\s+|--(?=\s|$)[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)|`(?<name>(?:``|[^`])+)`|'(?<single>(?:''|\\[\s\S]|[^'\\])*)'|"(?<double>(?:""|\\[\s\S]|[^"\\])*)"|(?<number>\d+(?:\.\d+)?|\.\d+)|(?<word>[\p{L}_@$][\p{L}\d_@$]*)|(?<sign><=>|<>|!=|<=|>=|&&|\|\||[\s\S])/gu;
	const tokens = [];
	for (const {groups} of text.matchAll(pattern))
	{
		if (groups.skip !== undefined) continue;
		if (groups.name !== undefined) tokens.push({type: 'name', value: groups.name.replaceAll('``', '`')});
		else if (groups.single !== undefined) tokens.push({type: 'string', value: sqlString(groups.single, "'")});
		else if (groups.double !== undefined) tokens.push({type: 'string', value: sqlString(groups.double, '"')});
		else if (groups.number !== undefined) tokens.push({type: 'number', value: groups.number});
		else if (groups.word !== undefined) tokens.push({type: 'word', value: groups.word});
		else tokens.push({type: 'sign', value: groups.sign});
	}
	return tokens;
}

// Text of a SQL string: '' stands for ', and \n for a line break
function sqlString(text, quote) {
	const escapes = {n: '\n', t: '\t', r: '\r', 0: '\0', b: '\b', Z: '\x1a'};
	return text.replace(/\\([\s\S])|(''|"")/g, (all, escaped, doubled) => {
		if (escaped) return escapes[escaped] ?? escaped;
		return doubled[0] == quote ? quote : doubled;
	});
}

// FOLLOW THE WORDS ONE BY ONE
class SqlReader {
	constructor(tokens) { this.tokens = tokens; this.at = 0; }
	get token() { return this.tokens[this.at] ?? {type: 'end', value: ''}; }
	get end() { return this.at >= this.tokens.length; }
	next() { return this.tokens[this.at++] ?? {type: 'end', value: ''}; }
	// Are the next words these ones? A name between backquotes or a string never counts as a word of the language
	sees(...words) {
		return words.every((word, i) => {
			const token = this.tokens[this.at + i];
			return token && ['word', 'sign'].includes(token.type) && (token.value.toUpperCase() == word);
		});
	}
	// Move on if the next words are these ones
	take(...words) {
		if (!this.sees(...words)) return false;
		this.at += words.length;
		return true;
	}
	expect(word) {
		if (!this.take(word)) throw new Error(`“${word}” expected, “${this.token.value}” found`);
	}
	// database.table or table
	path() {
		const names = [this.next().value];
		while (this.take('.')) names.push(this.next().value);
		return names;
	}
	// The content of a parenthesis, which can contain others
	group() {
		this.expect('(');
		const inside = [];
		for (let depth = 1; ; )
		{
			if (this.end) throw new Error('unclosed parenthesis');
			const token = this.next();
			if ((token.type == 'sign') && (token.value == '(')) depth++;
			if ((token.type == 'sign') && (token.value == ')') && (--depth == 0)) return inside;
			inside.push(token);
		}
	}
	// Everything up to the next comma that is not inside a parenthesis
	item() {
		const item = [];
		while (!this.end && !this.sees(','))
			if (this.sees('(')) item.push({type: 'sign', value: '('}, ...this.group(), {type: 'sign', value: ')'});
			else item.push(this.next());
		this.take(',');
		return item;
	}
}

// WRITE A CHECK CONSTRAINT LIKE MYSQL 8: `a`>=0 AND `a`<5 becomes ((`a` >= 0) and (`a` < 5))
function sqlCheck(tokens) {
	const reader = new SqlReader(tokens);
	const chain = (word, sign, part) => { // a and b and c
		const parts = [part()];
		while (reader.take(word) || reader.take(sign)) parts.push(part());
		return parts.length > 1 ? `(${parts.join(` ${word.toLowerCase()} `)})` : parts[0];
	};
	const or = () => chain('OR', '||', and);
	const and = () => chain('AND', '&&', compare);
	const compare = () => {
		if (reader.take('NOT')) return `(not(${compare()}))`;
		const left = value();
		for (const sign of ['<=', '>=', '<>', '!=', '=', '<', '>'])
			if (reader.take(sign)) return `(${left} ${sign == '!=' ? '<>' : sign} ${value()})`;
		if (reader.take('BETWEEN'))
		{
			const low = value();
			reader.expect('AND');
			return `(${left} between ${low} and ${value()})`;
		}
		if (reader.take('REGEXP') || reader.take('RLIKE')) return `regexp_like(${left},${value()})`;
		if (reader.take('NOT', 'REGEXP') || reader.take('NOT', 'RLIKE')) return `(not(regexp_like(${left},${value()})))`;
		if (reader.take('IS', 'NOT', 'NULL')) return `(${left} is not null)`;
		if (reader.take('IS', 'NULL')) return `(${left} is null)`;
		return left;
	};
	const value = () => {
		if (reader.sees('(')) { reader.next(); const inside = or(); reader.expect(')'); return inside; }
		if (reader.take('-')) return `-(${value()})`;
		const token = reader.next();
		if (token.type == 'number') return token.value;
		if (token.type == 'string') return `_utf8mb4${sqlQuote(token.value)}`;
		if ((token.type == 'word') && token.value.startsWith('_') && (reader.token.type == 'string')) return value(); // _utf8mb4'text'
		if ((token.type == 'word') && reader.take('('))
		{
			const values = [];
			while (!reader.take(')')) { values.push(or()); if (!reader.sees(')')) reader.expect(','); }
			return `${token.value.toLowerCase()}(${values.join(',')})`;
		}
		if (['name', 'word'].includes(token.type)) return `\`${token.value}\``;
		throw new Error(`“${token.value}” is not understood`);
	};
	const check = or();
	if (!reader.end) throw new Error(`“${reader.token.value}” is not understood`);
	return check;
}

// THE TYPE OF A COLUMN, as MySQL 8 shows it: INT(11) becomes int, BOOLEAN becomes tinyint(1)
function sqlType(reader) {
	const synonyms = {integer: 'int', dec: 'decimal', numeric: 'decimal', fixed: 'decimal', real: 'double', character: 'char'};
	let type = reader.next().value.toLowerCase();
	type = synonyms[type] ?? type;
	if (['boolean', 'bool'].includes(type)) return 'tinyint(1)';
	if (type == 'double') reader.take('PRECISION');
	if ((type == 'char') && reader.take('VARYING')) type = 'varchar';

	let size = '';
	if (reader.sees('('))
		size = reader.group().map(token => token.type == 'string' ? `'${token.value.replaceAll('\\', '\\\\').replaceAll("'", "''")}'` : token.value).join('');
	if (type == 'decimal') size = size ? (size.includes(',') ? size : `${size},0`) : '10,0';
	if ((type == 'char') && !size) size = '1';
	const integer = ['tinyint', 'smallint', 'mediumint', 'int', 'bigint'].includes(type);
	if (integer && !((type == 'tinyint') && (size == '1'))) size = ''; // MySQL 8 no longer shows the width of integers
	if (type == 'year') size = '';
	reader.take('SIGNED');
	return (size ? `${type}(${size})` : type) + (reader.take('UNSIGNED') ? ' unsigned' : '');
}

// THE DEFAULT VALUE, always a text: 0 becomes 0.00 in a decimal(5,2)
function sqlDefault(reader, type) {
	if (reader.take('NULL')) return null;
	if (reader.sees('(')) return reader.group().map(token => token.value).join('').toLowerCase(); // expression, like (uuid())
	if (reader.take('TRUE')) return '1';
	if (reader.take('FALSE')) return '0';
	const minus = reader.take('-') ? '-' : '';
	reader.take('+');
	const token = reader.next();
	const word = token.value.toUpperCase();
	if ((token.type == 'word') && ['CURRENT_TIMESTAMP', 'NOW', 'LOCALTIME', 'LOCALTIMESTAMP'].includes(word))
	{
		const size = reader.sees('(') ? reader.group().map(inside => inside.value).join('') : '';
		return `CURRENT_TIMESTAMP${size ? `(${size})` : ''}`;
	}
	if ((token.type == 'word') && reader.sees('(')) return `${token.value}(${reader.group().map(inside => inside.value).join('')})`.toLowerCase(); // MariaDB writes uuid() without the outer parenthesis
	const decimals = type.match(/^decimal\(\d+,(\d+)\)/)?.[1];
	return minus + (decimals ? Number(token.value).toFixed(decimals) : token.value);
}

// Write words back as they are, to keep what the generator does not use: COLLATE, ENGINE, AUTO_INCREMENT...
function sqlText(tokens) {
	return tokens.map(token => token.type == 'name' ? `\`${token.value}\`` : (token.type == 'string' ? sqlQuote(token.value) : token.value))
		.join(' ').replace(/ ?([(=,)]) ?/g, '$1').replace(/\)(?=\w)/g, ') ');
}

function sqlQuote(text) {
	return `'${text.replaceAll('\\', '\\\\').replaceAll("'", "''").replaceAll('\n', '\\n')}'`;
}

// A COLUMN: name, type, then its options in any order
function sqlColumn(table, reader, warn) {
	const name = reader.next().value;
	const type = sqlType(reader);
	const column = {name, type, nullable: true, default: null, comment: '', extra: ''};
	const extra = [];
	while (!reader.end)
	{
		if (reader.take('NOT', 'NULL')) column.nullable = false;
		else if (reader.take('NULL')) continue;
		else if (reader.take('PRIMARY', 'KEY')) { column.nullable = false; table.primary = [name]; }
		else if (reader.take('UNIQUE')) { reader.take('KEY'); table.keys.push({kind: 'UNIQUE KEY', name: '', fields: [`\`${name}\``]}); }
		else if (reader.take('DEFAULT')) column.default = sqlDefault(reader, type);
		else if (reader.take('COMMENT')) column.comment = reader.next().value;
		else if (reader.take('CHECK')) sqlAddCheck(table, reader.group(), warn, '', name);
		else if (reader.take('REFERENCES')) { reader.path(); reader.group(); } // MySQL does not create a foreign key written this way
		else if (reader.sees('(')) extra.push({type: 'sign', value: '('}, ...reader.group(), {type: 'sign', value: ')'});
		else extra.push(reader.next()); // COLLATE, CHARACTER SET, AUTO_INCREMENT, ON UPDATE... change nothing for the API
	}
	column.extra = sqlText(extra);
	table.columns.set(name, column);
}

// column: MariaDB can keep a check inside the line of its column. It has no name then
function sqlAddCheck(table, tokens, warn, name = '', column = '') {
	try
	{
		const check = sqlCheck(tokens);
		table.checks.push(check);
		if (table.checkNames) table.checkNames[check] = {name, column};
	}
	catch (error) { warn(`${table.name}: CHECK constraint ignored, ${error.message}`); }
}

// ONE LINE OF CREATE TABLE OR ALTER TABLE ... ADD: column, key or constraint
function sqlDefinition(table, reader, warn) {
	let constraint = '';
	if (reader.take('CONSTRAINT') && !reader.sees('CHECK') && !reader.sees('PRIMARY') && !reader.sees('FOREIGN') && !reader.sees('UNIQUE')) constraint = reader.next().value;
	if (reader.take('PRIMARY', 'KEY'))
	{
		while (!reader.end && !reader.sees('(')) reader.next();
		table.primary = reader.group().filter(token => token.value != ',').map(token => token.value);
		for (const name of table.primary)
			if (table.columns.has(name)) table.columns.get(name).nullable = false;
	}
	else if (reader.take('FOREIGN', 'KEY'))
	{
		if (!reader.sees('(')) reader.next();
		const names = tokens => tokens.filter(token => token.value != ',').map(token => token.value);
		const fields = names(reader.group());
		reader.expect('REFERENCES');
		const path = reader.path();
		const foreignKey = {name: constraint, fields, base: path.length > 1 ? path.at(-2) : table.base, table: path.at(-1), targets: names(reader.group())};
		foreignKey.actions = sqlText(reader.tokens.slice(reader.at)); // ON DELETE..., ON UPDATE...
		table.foreignKeys.push(foreignKey);
	}
	else if (reader.take('CHECK')) sqlAddCheck(table, reader.group(), warn, constraint);
	else if (['KEY', 'INDEX', 'UNIQUE', 'FULLTEXT', 'SPATIAL'].some(word => reader.sees(word))) // indexes change nothing for the API
	{
		const kind = ['UNIQUE', 'FULLTEXT', 'SPATIAL'].includes(reader.token.value.toUpperCase()) ? `${reader.next().value.toUpperCase()} KEY` : 'KEY';
		if (reader.sees('KEY') || reader.sees('INDEX')) reader.next();
		const name = reader.sees('(') ? '' : reader.next().value;
		const fields = new SqlReader(reader.group());
		const key = {kind, name, fields: []};
		while (!fields.end)
		{
			const [first, ...rest] = fields.item();
			key.fields.push(sqlText([first.type == 'word' ? {type: 'name', value: first.value} : first, ...rest])); // email and `email` are the same field
		}
		table.keys.push(key);
	}
	else sqlColumn(table, reader, warn);
}

// READ SEVERAL FILES: files = [{name, text}]
// Returns {bases, positions, warnings}: bases is a Map database => Map table => description, positions = {'base.table': [x, y]} in the diagram
function readSql(files) {
	const bases = new Map();
	const positions = {};
	const warnings = [];
	for (const file of files)
	{
		// The editor records the place of each table in a comment: -- position base.table 120 40
		for (const [, name, x, y] of file.text.matchAll(/^-- position (\S+) (\d+) (\d+)$/gm)) positions[name] = [Number(x), Number(y)];

		const warn = message => warnings.push(`${file.name}: ${message}`);
		// Database of a table written without it: the one of USE or CREATE DATABASE, otherwise the last one named in the file, otherwise the name of the file
		let current = file.name.split('/').at(-1).replace(/\.sql$/i, '');
		const locate = path => {
			if (path.length > 1) current = path.at(-2);
			return [current, path.at(-1)];
		};

		// Split into statements, separated by semicolons
		let statement = [];
		const statements = [];
		for (const token of [...sqlTokens(file.text), {type: 'sign', value: ';'}])
			if ((token.type == 'sign') && (token.value == ';')) { if (statement.length) statements.push(statement); statement = []; }
			else statement.push(token);

		for (const tokens of statements)
		{
			const reader = new SqlReader(tokens);
			try
			{
				if (reader.take('USE')) current = reader.next().value;
				else if (reader.take('CREATE', 'DATABASE') || reader.take('CREATE', 'SCHEMA'))
				{
					reader.take('IF', 'NOT', 'EXISTS');
					current = reader.next().value;
					if (!bases.has(current)) bases.set(current, new Map());
				}
				else if (reader.take('DROP', 'TABLE'))
				{
					reader.take('IF', 'EXISTS');
					do { const [base, name] = locate(reader.path()); bases.get(base)?.delete(name); } while (reader.take(','));
				}
				else if (reader.take('CREATE', 'TABLE')) sqlCreateTable(bases, reader, locate, warn);
				else if (reader.take('ALTER', 'TABLE')) sqlAlterTable(bases, reader, locate, warn);
				else if (reader.sees('CREATE') && tokens.some(token => (token.type == 'word') && (token.value.toUpperCase() == 'VIEW'))) warn('view ignored, only tables are read');
			}
			catch (error) { warn(`statement ignored (${tokens.slice(0, 5).map(token => token.value).join(' ')}…): ${error.message}`); }
		}
	}
	return {bases, positions, warnings};
}

function sqlCreateTable(bases, reader, locate, warn) {
	const mayExist = reader.take('IF', 'NOT', 'EXISTS');
	const [base, name] = locate(reader.path());
	if (mayExist && bases.get(base)?.has(name)) return;
	if (!reader.sees('(')) throw new Error('the list of columns is missing');
	const table = {base, name, comment: '', options: '', columns: new Map(), primary: [], keys: [], foreignKeys: [], checks: [], checkNames: {}};
	const lines = new SqlReader(reader.group());
	const items = [];
	while (!lines.end) items.push(lines.item());
	for (const item of items) sqlDefinition(table, new SqlReader(item), warn);
	sqlTableComment(table, reader);
	if (!bases.has(base)) bases.set(base, new Map());
	bases.get(base).set(name, table);
}

function sqlTableComment(table, reader) {
	const options = [];
	while (!reader.end)
		if (reader.take('COMMENT')) { reader.take('='); table.comment = reader.next().value; }
		else options.push(reader.next());
	if (options.length) table.options = sqlText(options);
}

function sqlAlterTable(bases, reader, locate, warn) {
	const [base, name] = locate(reader.path());
	const table = bases.get(base)?.get(name);
	if (!table) throw new Error('unknown table');
	while (!reader.end)
	{
		const change = new SqlReader(reader.item());
		if (change.take('ADD'))
		{
			change.take('COLUMN');
			if (change.sees('(')) // ADD (colonne, colonne)
			{
				const lines = new SqlReader(change.group());
				while (!lines.end) sqlDefinition(table, new SqlReader(lines.item()), warn);
			}
			else sqlDefinition(table, change, warn);
		}
		else if (change.take('MODIFY')) { change.take('COLUMN'); sqlColumn(table, change, warn); }
		else if (change.sees('COMMENT')) sqlTableComment(table, change);
		else if (change.sees('DROP') || change.sees('CHANGE') || change.sees('RENAME') || change.sees('ALTER'))
			warn(`${name}: “${change.tokens.slice(0, 4).map(token => token.value).join(' ')}” is not understood, write the final table instead`);
	}
}

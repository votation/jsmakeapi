// WRITE THE STRUCTURE IN SQL: the reverse of sql.js
// One file per database, to load into an empty one. Only the structure is written, never records.

// The default value, as written in CREATE TABLE
function sqlDefaultText({type, default: value}) {
	if (/^CURRENT_TIMESTAMP/.test(value)) return value;
	if (/^\w+\(.*\)$/.test(value)) return `(${value})`; // expression, like (uuid())
	if (/^(\w*int|decimal|double|float|bit)/.test(type) && /^-?[\d.]+$/.test(value)) return value;
	return sqlQuote(value);
}

function sqlColumnText(column) {
	return [`\`${column.name}\``, column.type, column.extra, column.nullable ? 'NULL' : 'NOT NULL',
		column.default === null ? '' : `DEFAULT ${sqlDefaultText(column)}`,
		column.comment ? `COMMENT ${sqlQuote(column.comment)}` : ''].filter(Boolean).join(' ');
}

// regexp_like() does not exist in MariaDB, REGEXP does. (?-i) at the start of the expression, understood by both, means that capitals count
function sqlCheckText(check) {
	return check.replace(/regexp_like\((`\w+`),_utf8mb4'((?:[^'\\]|\\.|'')*)'(,_utf8mb4'c')?\)/gs, (all, field, pattern, exactCase) => `(${field} REGEXP '${exactCase ? '(?-i)' : ''}${pattern}')`);
}

// name: with or without its database
function sqlTableText(table, name = `\`${table.base}\`.\`${table.name}\``) {
	const names = fields => fields.map(field => `\`${field}\``).join(', ');
	const lines = [
		...[...table.columns.values()].map(sqlColumnText),
		...(table.primary.length ? [`PRIMARY KEY (${names(table.primary)})`] : []),
		...table.keys.map(key => `${key.kind} ${key.name ? `\`${key.name}\` ` : ''}(${key.fields.join(', ')})`),
		...table.checks.map(check => `CHECK (${sqlCheckText(check)})`)];
	return `CREATE TABLE ${name} (\n  ${lines.join(',\n  ')}\n)${table.options ? ` ${table.options}` : ''}${table.comment ? ` COMMENT ${sqlQuote(table.comment)}` : ''};\n`;
}

// A COMPLETE DATABASE. positions = {'base.table': [x, y]}
function writeSql(base, tables, positions = {}) {
	let sql = `-- Structure of the database ${base}\nCREATE DATABASE IF NOT EXISTS \`${base}\` DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;
	for (const table of tables.values())
	{
		const place = positions[`${base}.${table.name}`];
		if (place) sql += `-- position ${base}.${table.name} ${place.join(' ')}\n`;
		sql += `${sqlTableText(table)}\n`;
	}
	// The links at the end: every table already exists when it gets linked
	for (const table of tables.values())
		for (const key of table.foreignKeys)
			sql += `ALTER TABLE \`${base}\`.\`${table.name}\` ADD FOREIGN KEY (\`${key.fields.join('`, `')}\`) REFERENCES \`${key.base}\`.\`${key.table}\` (\`${key.targets.join('`, `')}\`)${key.actions ? ` ${key.actions}` : ''};\n`;
	return sql;
}

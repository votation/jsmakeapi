// WRITE THE TEXTS OF THE PAGES, one file per language: lib/lang/en.js, lib/lang/fr.js...
// The messages come from lib/messages.json, in English and French. The names of your tables and fields come from the SQL.
// A text that nobody has written yet is left empty: "". The page then shows the text of the first language of the site.
const MESSAGES = JSON.parse(LIB_FILES['lib/messages.json']);
const textFile = language => `lib/lang/${language}.js`;

// The texts already in a file. The part between the braces is JSON, with lines of comments
function readTexts(name, text) {
	return text ? readJson(name, text.slice(text.indexOf('= {') + 2, text.lastIndexOf('}') + 1)) : {};
}

// outings_day_too_soon becomes "Outings day too soon"
const readableName = name => ucfirst(name.replace(/_uuid$/, '').replaceAll('_', ' '));

// The texts to give in each language: [{title, texts: [[identifier, text in English, text in the language of the SQL]]}]
function textGroups(tables, codes) {
	const groups = tables.map(({base, table, one, schema}) => {
		const texts = [[table, readableName(table), readableName(table)], [one, readableName(one.replace(/ie$/, 'y')), readableName(one)]];
		for (const [field, info] of Object.entries(schema.FIELDS))
		{
			const {text, names} = splitValues(info);
			texts.push([info.TRANSLATION, readableName(field), text || readableName(field)]);
			for (const [value, name] of names) texts.push([`${info.TRANSLATION}.${value}`, name, name]);
			if (info.ENUM) for (const choice of enumValues(info)) texts.push([`${info.TRANSLATION}.${choice}`, choice, choice]);
		}
		return {title: `${table} (server ${base})`, texts};
	});
	// The refusals of your own code: http_reply(400, "outings_day_too_soon")
	const refusals = Object.keys(codes).sort().flatMap(name => [...codes[name].matchAll(/http_reply\(\s*\d+\s*,\s*(['"])(\w+)\1/g)].map(found => found[2])).filter(name => !name.startsWith('no_summary_of_'));
	return [...groups, {title: 'Refusals of your code blocks', texts: refusals.map(name => [name, readableName(name), ''])}];
}

// THE FILE OF A LANGUAGE. known = the texts already written in this file: they are kept. Returns {name, text, missing: number of empty texts}
function textsOf(language, groups, sqlLanguage, known) {
	const done = new Set();
	let missing = 0;
	const lines = [];
	const add = (identifier, text) => {
		if (done.has(identifier)) return; // two servers can have a table of the same name
		done.add(identifier);
		if (!text) missing++;
		lines.push(`	${JSON.stringify(identifier)}: ${JSON.stringify(text)}`);
	};
	// A comment goes before the first text of its group
	const addTitle = title => lines.push(`\n	// ${title}`);

	addTitle('LANGUAGE');
	add('language_flag', known.language_flag || MESSAGES.flags[language] || ' ');
	addTitle('MESSAGES');
	for (const identifier in MESSAGES.en) add(identifier, known[identifier] || MESSAGES[language]?.[identifier] || '');
	for (const {title, texts} of groups)
	{
		if (texts.length) addTitle(title);
		for (const [identifier, english, sql] of texts) add(identifier, known[identifier] || (language == sqlLanguage && sql) || (language == 'en' ? english : ''));
	}
	const unused = Object.keys(known).filter(identifier => known[identifier] && !done.has(identifier));
	if (unused.length) addTitle('NO LONGER USED');
	for (const identifier of unused) add(identifier, known[identifier]);

	const content = lines.map((line, i) => line + (line.startsWith('\n') || (i == lines.length - 1) ? '' : ',')).join('\n');
	return {name: textFile(language), missing, text: `// TEXTS OF THE PAGES, language: ${language}
// Write the empty texts "" and change the others as you like. Leave the names between braces: {field}, {limit}... are filled in by the page.
// When you generate again, your texts are kept, if the generator can read this file: open the folder of the site first.
TEXTS['${language}'] = {${content}
};
`};
}

// The <script> lines that load the texts
function textScripts(languages, path = '') {
	return languages.map(language => `<script src="${path}${textFile(language)}"></script>`).join('\n	');
}

// English is always there: it is the language of last resort
function textLanguages(site) {
	return [...new Set([...(site.languages ?? [site.language ?? 'en']), 'en'])].filter(language => /^[\w-]+$/.test(language));
}

// AN EXAMPLE PAGE FOR EACH TABLE that a page can show: its list, and the form to add a record
function examplePages(site, tables) {
	const pages = [];
	for (const t of tables)
	{
		const method = t.listable && !t.disabled.includes('search') ? 'search' : (t.hasMy && !t.disabled.includes('my') ? 'my' : '');
		if (!method || (t.schema.MODE == 'ADMIN')) continue;
		const values = {folder: `../${site.folder.replaceAll('{base}', '{server}')}`, library: `../${site.js_library}`, generated: `../${site.js_file}`, texts: textScripts(textLanguages(site), '../'),
			key: `${t.base}_${t.table}`, table: t.table, record: t.one, method, add: t.writtableByCitizen && !t.disabled.includes('post') ? 'true' : 'false'};
		pages.push({name: `example/${values.key}.html`, text: LIB_FILES['lib/example.html'].replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all)});
	}
	return pages;
}

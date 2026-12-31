// THE LANGUAGES OF THE SITE: choose them in a list, and have the texts translated by an AI
// This page sends nothing: it writes a request to copy, then reads the answer you paste.
const LANGUAGES_AT_ONCE = 5; // an answer with too many languages would be cut

function siteLanguages() {
	const rule = siteRule('languages');
	return Array.isArray(rule) && rule.length ? rule : ['en'];
}
// Languages that some browsers cannot name
const RARE_LANGUAGES = {
	aa: 'Afar', ab: 'Abkhazian', av: 'Avaric', ba: 'Bashkir', bi: 'Bislama', bo: 'Tibetan', ce: 'Chechen', ch: 'Chamorro',
	cr: 'Cree', cu: 'Church Slavic', cv: 'Chuvash', dz: 'Dzongkha', ff: 'Fula', fj: 'Fijian', gv: 'Manx', ho: 'Hiri Motu',
	hz: 'Herero', ie: 'Interlingue', ii: 'Sichuan Yi', ik: 'Inupiaq', io: 'Ido', iu: 'Inuktitut', kg: 'Kongo', ki: 'Kikuyu',
	kj: 'Kuanyama', kl: 'Kalaallisut', kr: 'Kanuri', ks: 'Kashmiri', kv: 'Komi', kw: 'Cornish', li: 'Limburgish', lu: 'Luba-Katanga',
	mh: 'Marshallese', na: 'Nauru', nd: 'North Ndebele', ng: 'Ndonga', nr: 'South Ndebele', nv: 'Navajo', oj: 'Ojibwa', os: 'Ossetic',
	pi: 'Pali', rn: 'Rundi', sc: 'Sardinian', se: 'Northern Sami', sg: 'Sango', ss: 'Swati', ty: 'Tahitian', ve: 'Venda',
	vo: 'Volapük', za: 'Zhuang'
};
function languageTitle(code) {
	const known = new Intl.DisplayNames([document.documentElement.lang], {type: 'language'}).of(code);
	const name = (known == code) && RARE_LANGUAGES[code] ? T(RARE_LANGUAGES[code]) : known;
	return `${MESSAGES.flags[code] || '🌐'} ${name}`;
}
function changeLanguages(languages) {
	if (!setSiteRule('languages', languages)) return alert(T('languages is spread over several lines in your settings: change it there by hand.'));
	saveProject();
	if (project.files.length) generateProject(); // the files follow the list
	drawSiteLanguages();
}

// The chosen languages, then the list of the others. after: what to do after a change
function drawLanguagePicker(box, after = () => {}) {
	const languages = siteLanguages();
	const chosen = node(box, 'p', '', {className: 'languages'});
	for (const code of languages)
	{
		const button = node(chosen, 'button', `${languageTitle(code)} ×`, {type: 'button', title: T('Remove this language'), onclick: () => { changeLanguages(languages.filter(other => other != code)); after(); }});
		button.disabled = languages.length == 1;
	}
	const select = node(chosen, 'select');
	select.setAttribute('aria-label', T('Add a language'));
	select.append(new Option(T('Add a language'), ''));
	const others = Object.keys(MESSAGES.flags).filter(code => !languages.includes(code)).map(code => [code, languageTitle(code)]);
	others.sort((a, b) => a[1].replace(/^\S+ /, '').localeCompare(b[1].replace(/^\S+ /, ''), document.documentElement.lang));
	for (const [code, title] of others) select.append(new Option(`${title} (${code})`, code));
	select.onchange = () => { changeLanguages([...languages, select.value]); after(); };
}

// In the tab "Generate". The texts to translate are only known once the files are generated
function drawSiteLanguages() {
	const box = byId('site_languages');
	box.replaceChildren();
	node(box, 'h2', T('Languages of the site'));
	drawLanguagePicker(box);
	node(box, 'p', T('One file of texts per language, in lib/lang/. The first language is used when a text is missing. English and French messages are ready; the names of your tables and fields remain to be translated.'), {className: 'note'});
	const missing = Object.keys(project.missing);
	if (!project.files.length || !missing.length) return;

	node(box, 'p', T`Texts to translate: ${missing.map(code => `${languageTitle(code)} ${project.missing[code]}`).join(', ')}`);
	const now = missing.slice(0, LANGUAGES_AT_ONCE);
	const line = node(box, 'p');
	const copy = node(line, 'button', T`1. Copy the request for Claude: ${now.map(languageTitle).join(', ')}`, {type: 'button'});
	copy.onclick = async () => {
		try { await navigator.clipboard.writeText(translationRequest(now)); copy.textContent = T('Copied: paste it into Claude'); }
		catch { answer.value = translationRequest(now); answer.select(); } // the browser refuses to copy: copy it by hand
	};
	const answer = node(box, 'textarea', '', {id: 'translation_answer', rows: 3, spellcheck: false, placeholder: T('2. Paste the answer here')});
	answer.oninput = () => { if (answer.isConnected && (answer.value.trim().endsWith('}') || answer.value.trim().endsWith('```'))) readTranslations(answer.value); };
	node(box, 'p', T('The request holds the names of your tables and fields, never your data. It only leaves this page if you paste it somewhere.'), {className: 'note'});
}

// The texts of a language, as they were just generated
function generatedTexts(code) {
	return readTexts(textFile(code), project.files.find(file => file.name == textFile(code)).text);
}

function translationRequest(languages) {
	const reference = {...generatedTexts('en'), ...Object.fromEntries(Object.entries(generatedTexts(siteLanguages()[0])).filter(([, text]) => text))};
	const wanted = Object.fromEntries(languages.map(code => [code, Object.entries(generatedTexts(code)).filter(([, text]) => !text).map(([name]) => name)]));
	const texts = Object.fromEntries([...new Set(Object.values(wanted).flat())].map(name => [name, reference[name]]));
	const same = Object.values(wanted).every(names => names.length == Object.keys(texts).length);
	return `Translate the texts of a web site into these languages: ${languages.join(', ')}.
They are labels of forms, titles of lists and error messages. The identifier of each text says where it is used: server.table.field, then the choice of a list.
Keep labels short. Keep the words between braces, such as {field} or {limit}, exactly as they are. Use the punctuation and quotation marks of each language.
Answer only with JSON, one object per language: {${languages.map(code => `"${code}": {"identifier": "translation"}`).join(', ')}}
${same ? '' : `Texts wanted for each language: ${JSON.stringify(wanted)}\n`}
Texts:
${JSON.stringify(texts, null, 1)}`;
}

// READ THE ANSWER: only the texts that exist are kept, and only if their words between braces are intact
function readTranslations(text) {
	let answer;
	try { answer = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); }
	catch { return; } // not finished yet
	const braces = value => (value.match(/\{\w+\}/g) ?? []).sort().join();
	const english = generatedTexts('en');
	let count = 0;
	const refused = [];
	for (const code of Object.keys(answer).filter(code => project.missing[code]))
	{
		const texts = generatedTexts(code);
		for (const [name, value] of Object.entries(answer[code]))
		{
			if (!(name in texts) || texts[name] || (typeof value != 'string') || !value.trim()) continue; // a text already written is never replaced
			if (braces(value) != braces(english[name])) { refused.push(`${code} ${name}`); continue; }
			texts[name] = value.trim();
			count++;
		}
		project.texts[textFile(code)] = `TEXTS = ${JSON.stringify(texts)}`;
	}
	if (count) { generateProject(); saveProject(); drawSiteLanguages(); }
	node(byId('site_languages'), 'p', T`${count} translations added.`, {className: count ? 'success' : 'warning'});
	if (refused.length) node(byId('site_languages'), 'p', T`Refused, a word between braces has changed: ${refused.join(', ')}`, {className: 'warning'});
}

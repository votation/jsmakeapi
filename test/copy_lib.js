// COPY lib/ INTO js/lib_files.js, for the archive: the page index.html may not read files by itself. Run it after each change in lib/
//   node test/copy_lib.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const quote = text => '`' + text.replace(/\\|`|\$\{/g, '\\$&') + '`';
const names = fs.readdirSync(`${root}/lib`).filter(name => /\.(php|py|js|css|html|json)$/.test(name) && (name != 'generated.js')).sort();
const files = names.map(name => `'lib/${name}': ${quote(fs.readFileSync(`${root}/lib/${name}`, 'utf8'))}`);
const text = `// COPY OF THE FILES OF lib/, to put them in the archive. Written by test/copy_lib.js: do not edit it by hand
const LIB_FILES = {
${files.join(',\n\n')}
};
`;
if (process.argv[2] != 'check') fs.writeFileSync(`${root}/js/lib_files.js`, text);
else if (fs.readFileSync(`${root}/js/lib_files.js`, 'utf8') != text) throw new Error('js/lib_files.js is out of date: node test/copy_lib.js');
